import type { Candidate, ExtractionRequest, ExtractionSource, Outcome, Span } from './contracts';
import { sensitive } from '../security/privacyGuard';

export interface RangeReader extends ExtractionSource {
  lineAtOffset(offset: number): number;
  lineStart(line: number): number;
  wordAt(offset: number): Span | undefined;
}

export interface LocalSelection extends Candidate {
  // Local inputs to the privacy finalizer only. Never pass the candidate to a prompt.
  readonly window: { start: number; before: string; target: string; after: string };
}

function valid({ start, end }: Span, length: number) {
  return (
    Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end >= start && end <= length
  );
}

export function word(source: RangeReader, cursor: number): Span | undefined {
  const line = source.lineAtOffset(cursor);
  const first = source.lineStart(line);
  const last = source.lineStart(line + 1);
  const suggested = source.wordAt(cursor);
  if (
    suggested &&
    valid(suggested, source.length) &&
    suggested.start >= first &&
    suggested.end <= last &&
    suggested.start <= cursor &&
    cursor < suggested.end &&
    suggested.end - suggested.start <= 180
  ) {
    const token = source.read(suggested.start, suggested.end);
    if (!/[\s\p{Cs}]/u.test(token) && /[\p{ID_Start}_]/u.test(token)) return suggested;
  }
  const start = Math.max(first, cursor - 181);
  const end = Math.min(last, cursor + 181);
  const text = source.read(start, end);
  for (const match of text.matchAll(/[\p{ID_Continue}]+/gu)) {
    const left = start + match.index;
    const right = left + match[0].length;
    if (
      left <= cursor &&
      cursor < right &&
      right - left <= 180 &&
      /^[\p{ID_Start}_]/u.test(match[0]) &&
      (left > start || start === first) &&
      (right < end || end === last)
    )
      return { start: left, end: right };
  }
}

export function extractGeneric(
  request: ExtractionRequest & { source: RangeReader },
): Outcome<LocalSelection> {
  const { source, cancellation, selection } = request;
  if (cancellation?.isCancellationRequested) return { state: 'cancelled' };
  if (source.lineCount > 12000 || source.length > 262144)
    return { state: 'blocked', reason: 'policy' };
  const version = source.version;
  if (!valid(request.target, source.length)) return { state: 'blocked', reason: 'target' };
  const span =
    request.target.start === request.target.end
      ? word(source, request.target.start)
      : request.target;
  if (!span) return { state: 'blocked', reason: 'target' };
  const { start, end } = span;
  if (end - start > 8000 || end - start > request.maxContextSize)
    return { state: 'blocked', reason: 'limit' };
  const target = source.read(start, end);
  if (target.length !== end - start || !target.trim() || /\p{Cs}/u.test(target))
    return { state: 'blocked', reason: 'target' };
  const left = Math.max(start - 512, source.lineStart(Math.max(0, source.lineAtOffset(start) - 2)));
  const right = Math.min(
    end + 512,
    source.lineStart(Math.min(source.lineCount, source.lineAtOffset(end - 1) + 3)),
  );
  const before = source.read(left, start);
  const after = source.read(end, right);
  if (cancellation?.isCancellationRequested || version !== source.version)
    return { state: 'cancelled' };
  if (before.length !== start - left || after.length !== right - end)
    return { state: 'blocked', reason: 'policy' };
  if (sensitive(target) || sensitive(before + target + after))
    return { state: 'blocked', reason: 'sensitive' };
  return {
    state: 'ok',
    value: {
      target: { start, end },
      window: {
        start,
        before: before.replace(/^\p{Cs}/u, ''),
        target,
        after: after.replace(/\p{Cs}$/u, ''),
      },
      coverage: 'uncertain',
      masks: [],
      facts: [],
      mode: !selection
        ? 'hover'
        : /[\r\n]/.test(target) || target.length > 150
          ? 'walkthrough'
          : 'explicit',
    },
  };
}
