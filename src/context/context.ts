import type { ContextHints } from './meaningTypes';

export interface Target {
  start: number;
  end: number;
  selection: boolean;
  includeComments: boolean;
  includeKeywords: boolean;
  includeStringLiterals: boolean;
  maxContextSize: number;
}
export interface CodeContext extends ContextHints {
  language: string;
  symbol: string;
  mode?: 'explicit' | 'walkthrough';
  role: string;
  enclosing: string[];
  evidence: string[];
  snippet: string;
}
export interface ParseRequest {
  id: number;
  revision: number;
  source?: string;
  language: string;
  target: Target;
}
export interface ParseResponse {
  id: number;
  context?: CodeContext;
  problem?: ContextProblem;
}

const messages = {
  document:
    'This document exceeds the local parser limit of 12,000 lines or 262,144 characters. Try a smaller file.',
  syntax: 'Incomplete syntax prevents safe parsing here. Finish open strings or blocks and retry.',
  sensitive:
    'This target or nearby context may contain sensitive data. Select unrelated code without private values.',
  limit:
    'The selection and required context exceed the context limit. Select less code or increase the HoverLearn context limit.',
  masked: 'Only masked comments or literals remain. Include the surrounding expression.',
  target: 'Select a complete identifier or expression and try again.',
  worker: 'The local parser could not finish. Retry with a smaller file.',
} as const;
export type ContextProblem = keyof typeof messages;
export class ContextFailure extends Error {
  constructor(readonly problem: ContextProblem) {
    super(messages[problem]);
  }
}
