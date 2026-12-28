import * as vscode from 'vscode';
import type { Fact } from './contracts';
import type { Lookup, EvidenceRunner } from './evidenceRunner';
import { sensitive } from '../security/privacyGuard';

// The caller supplies a real argument position. Confirm the innermost
// parenthesis and comma index locally, dropping syntax we cannot classify.
function callSite({ document, range }: Lookup) {
  const cursor = range.start;
  if (cursor.character > 512 || !document.validateRange(range).isEqual(range)) return;
  const prefix = document.getText(new vscode.Range(cursor.with(undefined, 0), cursor));
  if (!/^[\p{ID_Continue}$.(), \t]*$/u.test(prefix) || sensitive(prefix)) return;
  const stack: { name: string; index: number; offset: number }[] = [];
  for (let i = 0; i < prefix.length; i++) {
    if (prefix[i] === '(') {
      const name = prefix.slice(0, i).match(/([\p{ID_Start}_$][\p{ID_Continue}$]*)\s*$/u)?.[1];
      if (!name || name.length > 80 || stack.length >= 12) return;
      stack.push({ name, index: 0, offset: prefix.slice(0, i).lastIndexOf(name) });
    } else if (prefix[i] === ')') {
      if (!stack.pop()) return;
    } else if (prefix[i] === ',') {
      const frame = stack.at(-1);
      if (!frame) return;
      frame.index++;
    }
  }
  return stack.at(-1);
}

async function collect(runner: EvidenceRunner, lookup: Lookup, intent: Lookup['intent']) {
  const { document, token } = lookup;
  const { version, languageId } = document;
  const evidence = await runner.collect({ ...lookup, intent });
  if (
    !token.isCancellationRequested &&
    !document.isClosed &&
    document.version === version &&
    document.languageId === languageId &&
    lookup.eligible()
  )
    return evidence;
}

export async function signatureShape(
  runner: EvidenceRunner,
  lookup: Lookup,
): Promise<Fact | undefined> {
  try {
    if (lookup.token.isCancellationRequested || lookup.document.isClosed || !lookup.eligible())
      return;
    const site = callSite(lookup);
    if (!site) return;
    const raw = (await collect(runner, lookup, 'argument'))?.signature as
      vscode.SignatureHelp | undefined;
    if (
      !raw ||
      !Array.isArray(raw.signatures) ||
      raw.signatures.length !== 1 ||
      raw.activeSignature !== 0
    )
      return;
    const signature = raw.signatures[0]!;
    if (!Array.isArray(signature.parameters) || signature.parameters.length > 32) return;
    const active = signature.activeParameter ?? raw.activeParameter;
    const count = signature.parameters.length;
    if (active !== site.index || active >= count) return;
    const label = signature.label;
    if (
      typeof label !== 'string' ||
      label.length > 512 ||
      !label.startsWith(site.name + '(') ||
      !label.endsWith(')') ||
      /[\p{Cc}\p{Cf}`<>[\]\\/]/u.test(label) ||
      sensitive(label) ||
      label.slice(site.name.length + 1, -1).split(',').length !== count
    )
      return;
    // Discard all provider strings, including parameter names, defaults and docs.
    const start = lookup.document.offsetAt(lookup.range.start.with(undefined, site.offset));
    return {
      origin: 'editor',
      kind: 'signature',
      span: { start, end: start + site.name.length },
      value: 'parameter ' + (active + 1) + ' of ' + count,
    };
  } catch {
    return;
  }
}

const kinds = new Set([
  'namespace',
  'class',
  'type',
  'enum',
  'interface',
  'struct',
  'typeParameter',
  'parameter',
  'variable',
  'property',
  'enumMember',
  'event',
  'function',
  'method',
  'macro',
  'keyword',
  'modifier',
  'comment',
  'string',
  'number',
  'regexp',
  'operator',
  'decorator',
]);
const modifiers = new Set([
  'declaration',
  'definition',
  'readonly',
  'static',
  'deprecated',
  'abstract',
  'async',
  'modification',
  'documentation',
  'defaultLibrary',
]);

export async function tokenKinds(runner: EvidenceRunner, lookup: Lookup): Promise<readonly Fact[]> {
  try {
    const evidence = await collect(runner, lookup, 'classification');
    const legend = evidence?.legend as vscode.SemanticTokensLegend | undefined;
    const data = (evidence?.tokens as vscode.SemanticTokens | undefined)?.data;
    if (
      !legend ||
      !Array.isArray(legend.tokenTypes) ||
      !Array.isArray(legend.tokenModifiers) ||
      legend.tokenTypes.length > 256 ||
      legend.tokenModifiers.length > 32 ||
      new Set(legend.tokenTypes).size !== legend.tokenTypes.length ||
      new Set(legend.tokenModifiers).size !== legend.tokenModifiers.length ||
      [...legend.tokenTypes, ...legend.tokenModifiers].some(
        (label) => typeof label !== 'string' || !label.length || label.length > 80,
      ) ||
      !(data instanceof Uint32Array) ||
      data.length % 5 ||
      data.length > 5 * 512
    )
      return [];
    const { document, range } = lookup;
    const facts: Fact[] = [];
    let line = 0,
      character = 0,
      previousEnd = 0;
    for (let i = 0; i < data.length; i += 5) {
      const delta = data[i]!,
        length = data[i + 2]!,
        bits = data[i + 4]!;
      line += delta;
      character = (delta === 0 ? character : 0) + data[i + 1]!;
      const kind = legend.tokenTypes[data[i + 3]!];
      if (
        !length ||
        length > 512 ||
        line >= document.lineCount ||
        character > 262144 ||
        typeof kind !== 'string' ||
        bits >= 2 ** legend.tokenModifiers.length
      )
        return [];
      const span = new vscode.Range(line, character, line, character + length);
      if (!range.contains(span) || !document.validateRange(span).isEqual(span)) return [];
      const start = document.offsetAt(span.start);
      if (start < previousEnd || /\p{Cs}/u.test(document.getText(span))) return [];
      previousEnd = start + length;
      if (!kinds.has(kind)) continue;
      const labels = [kind];
      for (let bit = 0; bit < legend.tokenModifiers.length; bit++) {
        const modifier = legend.tokenModifiers[bit]!;
        if (bits & (1 << bit) && modifiers.has(modifier)) labels.push(modifier);
      }
      if (facts.length < 5)
        facts.push({
          origin: 'editor',
          kind: 'token',
          span: { start, end: previousEnd },
          value: labels.join(' '),
        });
    }
    return facts;
  } catch {
    return [];
  }
}
