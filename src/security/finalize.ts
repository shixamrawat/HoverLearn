import type { LocalSelection } from '../context/generic';
import type { CodeContext } from '../context/context';
import { validLanguageId } from '../context/language';
import type { Candidate, Fact, Outcome } from '../context/contracts';
import { allowedFile, excludedPath, sensitive } from './privacyGuard';

export interface SelectionPolicy {
  trusted: boolean;
  path: string;
  scheme: string;
  excludedPaths: string[];
  languageId: string;
  includeKeywords: boolean;
  maxContextSize: number;
}

// Only the target may be serialized. Guard text is local and bounded by the reader.
export interface SelectionWindow {
  start: number;
  before: string;
  target: string;
  after: string;
}

export type ReviewPayload = Readonly<{ review: true; serialized: string }>;

const unsafeText = /(?![\r\n\t])[\p{Cs}\p{Bidi_Control}\p{Cc}]/u;
const keyword =
  /^(?:if|else|return|while|for|class|def|fn|func|function|let|var|const|import|from|select|where|new|switch|case|break|continue|try|catch|throw|async|await|yield|true|false|null|none)$/i;

// Scan the entire window so a selection starting inside a recognizable literal
// cannot evade masking. Incomplete delimiters consume the remaining window.
function filter(window: SelectionWindow, candidate: Candidate) {
  const { before, target, after, start } = window;
  const text = before + target + after;
  const chars = target.split('');
  const mask = (a: number, b: number) => {
    for (let i = Math.max(0, a); i < Math.min(chars.length, b); i++) {
      if (chars[i] !== '\r' && chars[i] !== '\n') chars[i] = ' ';
    }
  };
  let lastEnd = 0;
  for (const span of candidate.masks) {
    if (
      !Number.isSafeInteger(span.start) ||
      !Number.isSafeInteger(span.end) ||
      span.start < lastEnd ||
      span.end <= span.start
    )
      return;
    lastEnd = span.end;
    mask(span.start - start, span.end - start);
  }
  const tokens =
    /<!--|\/\*|\/\/|--|<<|r#{1,16}"|#|"""|'''|"|'|`|\b(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?)\b/gi;
  for (let match = tokens.exec(text); match; match = tokens.exec(text)) {
    const token = match[0];
    let end = tokens.lastIndex;
    if (token.startsWith('<<')) end = text.length;
    else if (['//', '--', '#'].includes(token)) {
      while (end < text.length && !/[\r\n]/.test(text[end]!)) end++;
    } else if (!/^\d/.test(token)) {
      const close =
        token === '<!--'
          ? '-->'
          : token === '/*'
            ? '*/'
            : /^r#/i.test(token)
              ? '"' + token.slice(1, -1)
              : token;
      while (end < text.length) {
        if (text.startsWith(close, end)) {
          end += close.length;
          break;
        }
        if (text[end] === '\\' && close === token) end++;
        end++;
      }
    }
    mask(match.index - before.length, end - before.length);
    tokens.lastIndex = end;
  }
  return chars.join('');
}

// Accept only identifiers independently present in the filtered selection.
// Neither an origin tag nor text resembling an import grants library authority.
function evidence(facts: readonly Fact[], snippet: string, start: number) {
  const priority = ['binding', 'scope', 'token'];
  const unique = new Map<string, Fact>();
  for (const fact of facts) {
    const { kind, span, value } = fact;
    const offset = span.start - start;
    if (
      !priority.includes(kind) ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      value.length > 180 ||
      !/^[_\p{L}][\p{L}\p{N}_]*$/u.test(value) ||
      span.end !== span.start + value.length ||
      snippet.slice(offset, offset + value.length) !== value
    )
      continue;
    unique.set(JSON.stringify([kind, offset, value]), fact);
  }
  return [...unique.values()]
    .sort(
      (a, b) =>
        priority.indexOf(a.kind) - priority.indexOf(b.kind) ||
        a.span.start - b.span.start ||
        a.span.end - b.span.end,
    )
    .slice(0, 5)
    .map((f) => f.kind + ' ' + f.value);
}

function checkedSnippet(
  policy: SelectionPolicy,
  window: SelectionWindow,
  candidate: Candidate,
): Outcome<string> {
  const { languageId, maxContextSize } = policy;
  const { start, before, target, after } = window;
  if (
    !policy.trusted ||
    !allowedFile(policy.path, policy.scheme) ||
    excludedPath(policy.path, policy.excludedPaths) ||
    !validLanguageId(languageId)
  )
    return { state: 'blocked', reason: 'policy' };
  if (
    !Number.isSafeInteger(start) ||
    start < before.length ||
    candidate.target.start !== start ||
    candidate.target.end !== start + target.length ||
    !target.trim() ||
    unsafeText.test(target)
  )
    return { state: 'blocked', reason: 'target' };
  if (
    !Number.isInteger(maxContextSize) ||
    maxContextSize < 300 ||
    maxContextSize > 8000 ||
    target.length > maxContextSize ||
    before.length > 512 ||
    after.length > 512 ||
    candidate.facts.length > 128 ||
    candidate.masks.length > 8000
  )
    return { state: 'blocked', reason: 'limit' };
  if (candidate.facts.some((f) => typeof f.value !== 'string' || f.value.length > 8000 || !f.span))
    return { state: 'blocked', reason: 'policy' };
  if (
    sensitive(target) ||
    sensitive(before + target + after) ||
    sensitive(languageId) ||
    candidate.facts.some((f) => sensitive(f.value))
  )
    return { state: 'blocked', reason: 'sensitive' };
  const snippet = filter(window, candidate);
  if (!snippet?.trim() || unsafeText.test(snippet)) return { state: 'blocked', reason: 'masked' };
  if (!policy.includeKeywords && keyword.test(snippet.trim()))
    return { state: 'blocked', reason: 'target' };
  return { state: 'ok', value: snippet };
}

export function finalizeSelection(
  policy: SelectionPolicy,
  window: SelectionWindow,
  candidate: Candidate,
): Outcome<ReviewPayload> {
  if (!['walkthrough', 'explicit'].includes(candidate.mode))
    return { state: 'blocked', reason: 'policy' };
  const result = checkedSnippet(policy, window, candidate);
  if (result.state !== 'ok') return result;
  const { languageId, maxContextSize } = policy;
  const { start } = window;
  const snippet = result.value;
  const context = {
    language: languageId,
    mode: candidate.mode,
    symbol: 'selection',
    role: 'selected code',
    snippet,
    enclosing: [],
    evidence: evidence(candidate.facts, snippet, start),
  };
  for (;;) {
    const serialized = JSON.stringify(context);
    if (sensitive(serialized)) return { state: 'blocked', reason: 'sensitive' };
    if (serialized.length <= maxContextSize)
      return { state: 'ok', value: Object.freeze({ review: true, serialized }) };
    if (!context.evidence.pop()) return { state: 'blocked', reason: 'limit' };
  }
}

// This is a separate user opt-in for a single name, never permission to send
// a selection, surrounding text, provider output or a raw syntax fragment.
export function identifierContext(
  policy: SelectionPolicy & { automaticIdentifiers: boolean; enabled: boolean },
  candidate: LocalSelection,
  prefix: (end: number) => string,
): CodeContext | undefined {
  if (!policy.enabled || !policy.automaticIdentifiers || candidate.mode !== 'hover') return;
  const { target, before, after, start } = candidate.window;
  if (
    !isIdentifier(target) ||
    /[\p{ID_Continue}$]$/u.test(before) ||
    /^[\p{ID_Continue}$]/u.test(after)
  )
    return;
  const checked = checkedSnippet(policy, candidate.window, candidate);
  if (checked.state !== 'ok' || checked.value !== target) return;

  // The short review window can start inside a multiline literal or comment.
  // Check from the beginning of the size-limited document locally as well.
  if (start > before.length) {
    const preceding = prefix(start);
    if (
      preceding.length !== start ||
      filter({ ...candidate.window, before: preceding }, candidate) !== target
    )
      return;
  }
  const left = before
    .split(/[\r\n]/)
    .at(-1)!
    .trimEnd();
  const right = after.split(/[\r\n]/)[0]!.trimStart();
  const role = apparentRole(left, right);
  return {
    language: policy.languageId,
    symbol: target,
    role,
    snippet: target,
    enclosing: [],
    evidence: [],
  };
}

function apparentRole(left: string, right: string) {
  const member = /(?:\.|::|->)$/.test(left);
  if (right.startsWith('(')) return member ? 'possible member call' : 'possible call';
  if (member) return 'possible member';
  if (/<\/?$/.test(left)) return 'possible tag';
  if (/^=(?!=|>)/.test(right)) return 'possible assignment target';
  if (right.startsWith(':')) return 'possible field';
  return 'identifier';
}

export function isIdentifier(text: string) {
  return (
    text.length <= 180 &&
    /^[\p{ID_Start}_$][\p{ID_Continue}$]*(?:-[\p{ID_Continue}]+)*$/u.test(text) &&
    !/[\p{Cf}]/u.test(text)
  );
}
