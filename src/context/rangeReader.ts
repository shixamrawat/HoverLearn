import { Position, Range, type TextDocument } from 'vscode';
import type { RangeReader } from './generic';

// The line after the last one is a sentinel at EOF. Avoid lineAt on huge lines.
export function rangeReader(document: TextDocument): RangeReader {
  const lineStart = (line: number) => document.offsetAt(new Position(line, 0));
  return {
    get version() {
      return document.version;
    },
    get lineCount() {
      return document.lineCount;
    },
    get length() {
      return lineStart(document.lineCount);
    },
    lineStart,
    lineAtOffset: (offset) => document.positionAt(offset).line,
    read: (start, end) =>
      document.getText(new Range(document.positionAt(start), document.positionAt(end))),
    wordAt(offset) {
      const range = document.getWordRangeAtPosition(document.positionAt(offset));
      if (range)
        return { start: document.offsetAt(range.start), end: document.offsetAt(range.end) };
    },
  };
}
