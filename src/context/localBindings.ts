import * as vscode from 'vscode';
import type { Fact } from './contracts';
import type { EvidenceRunner, Lookup } from './evidenceRunner';
import { sensitive } from '../security/privacyGuard';

interface LocalFact extends Fact {
  readonly symbolKind?: vscode.SymbolKind;
}

function valid(doc: vscode.TextDocument, range: unknown): range is vscode.Range {
  return range instanceof vscode.Range && !range.isEmpty && doc.validateRange(range).isEqual(range);
}

function local(doc: vscode.TextDocument, uri: unknown) {
  return uri instanceof vscode.Uri && uri.toString() === doc.uri.toString();
}

const namePattern = /^[\p{ID_Start}_$][\p{ID_Continue}$]{0,79}$/u;
function identifier(doc: vscode.TextDocument, range: vscode.Range) {
  if (!range.isSingleLine || range.end.character - range.start.character > 80) return;
  const name = doc.getText(range);
  if (!namePattern.test(name) || sensitive(name)) return;
  const start = doc.offsetAt(range.start);
  const left = doc.getText(new vscode.Range(doc.positionAt(Math.max(0, start - 2)), range.start));
  const right = doc.getText(
    new vscode.Range(range.end, doc.positionAt(doc.offsetAt(range.end) + 2)),
  );
  if (/[\p{ID_Continue}$]$/u.test(left) || /^[\p{ID_Continue}$]/u.test(right)) return;
  return { value: name, span: { start, end: start + name.length } };
}

// Keep only the selected declaration identifier. Drop initializers, default
// arguments, documentation and surrounding body even for same-file links.
function binding(doc: vscode.TextDocument, target: vscode.Range, hits: unknown): Fact | undefined {
  if (!Array.isArray(hits) || !hits.length || hits.length > 32) return;
  const locations: vscode.Range[] = [];
  for (const hit of hits) {
    if (!hit || typeof hit !== 'object') return;
    const link = 'targetUri' in hit;
    if (!local(doc, link ? hit.targetUri : hit.uri)) return;
    const range = link ? hit.targetRange : hit.range;
    const selection = link ? (hit.targetSelectionRange ?? range) : range;
    if (!valid(doc, range) || !valid(doc, selection) || !range.contains(selection)) return;
    if (
      link &&
      hit.originSelectionRange !== undefined &&
      (!valid(doc, hit.originSelectionRange) || !hit.originSelectionRange.contains(target))
    )
      return;
    if (locations.length && !locations[0]!.isEqual(selection)) return;
    locations.push(selection);
  }
  const use = identifier(doc, target);
  const declaration = identifier(doc, locations[0]!);
  if (!use || !declaration || use.value !== declaration.value) return;
  return { origin: 'editor', kind: 'binding', ...declaration };
}

function scope(
  doc: vscode.TextDocument,
  target: vscode.Range,
  outline: unknown,
): LocalFact | undefined {
  if (!Array.isArray(outline) || outline.length > 128) return;
  const stack = outline.map((item) => ({
    item,
    depth: 0,
    parent: undefined as vscode.Range | undefined,
  }));
  let remaining = 128;
  let best: { range: vscode.Range; fact: LocalFact } | undefined;
  while (stack.length) {
    const { item, depth, parent } = stack.pop()!;
    if (--remaining < 0 || depth > 12 || !item || typeof item !== 'object') return;
    const flat = !('selectionRange' in item);
    if (item.location && !local(doc, item.location.uri)) continue;
    const range = flat ? item.location?.range : item.range;
    if (!valid(doc, range) || !range.contains(target) || (parent && !parent.contains(range)))
      continue;
    if (!flat) {
      if (!Array.isArray(item.children) || item.children.length > remaining - stack.length) return;
      for (const child of item.children)
        stack.push({ item: child, depth: depth + 1, parent: range });
    }
    const { name, kind } = item;
    if (
      typeof name !== 'string' ||
      !namePattern.test(name) ||
      sensitive(name) ||
      !Number.isInteger(kind) ||
      kind < 0 ||
      kind > vscode.SymbolKind.TypeParameter
    )
      continue;
    let selection = item.selectionRange;
    if (flat) {
      // Flat symbols have no name span. Require one whole identifier on the
      // first line of the reported range, before the active use.
      const start = range.start;
      const end = doc.validatePosition(start.translate(0, 180));
      const prefix = doc.getText(
        new vscode.Range(start, end.isBefore(range.end) ? end : range.end),
      );
      const matches = [...prefix.matchAll(/[\p{ID_Continue}$]+/gu)].filter((m) => m[0] === name);
      if (matches.length !== 1 || matches[0]!.index + name.length === 180) continue;
      const left = start.translate(0, matches[0]!.index);
      selection = new vscode.Range(left, left.translate(0, name.length));
    }
    if (!valid(doc, selection) || !range.contains(selection) || selection.end.isAfter(target.start))
      continue;
    const anchor = identifier(doc, selection);
    if (!anchor || anchor.value !== name) continue;
    if (best) {
      if (best.range.isEqual(range)) {
        if (
          best.fact.value !== name ||
          best.fact.symbolKind !== kind ||
          best.fact.span.start !== anchor.span.start
        )
          return;
        continue;
      }
      if (range.contains(best.range)) continue;
      if (!best.range.contains(range)) return;
    }
    best = { range, fact: { origin: 'editor', kind: 'scope', symbolKind: kind, ...anchor } };
  }
  return best?.fact;
}

export async function localBindings(
  runner: EvidenceRunner,
  lookup: Lookup,
): Promise<readonly LocalFact[]> {
  const { document, range } = lookup;
  const { version, languageId } = document;
  try {
    const evidence = await runner.collect({ ...lookup, intent: 'identifier' });
    if (
      lookup.token.isCancellationRequested ||
      document.isClosed ||
      document.version !== version ||
      document.languageId !== languageId ||
      !lookup.eligible()
    )
      return [];
    return [
      binding(document, range, evidence.definition),
      scope(document, range, evidence.symbols),
    ].filter((fact): fact is LocalFact => !!fact);
  } catch {
    return [];
  }
}
