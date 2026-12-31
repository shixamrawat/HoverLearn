import { ContextFailure } from './context/context';
import * as vscode from 'vscode';
import { ExplanationError, Problem } from './ai/provider';

import { basename } from 'node:path';
import { formatterVersion } from './hover/markdownFormatter';
import type { AIProvider } from './ai/provider';
import { sensitive } from './security/privacyGuard';

export interface ResponseInfo {
  source: 'cache' | 'live AI';
  fallback: boolean;
  latency: number;
  contextMs: number;
  feedbackMs?: number;
  aiMs?: number;
  formatMs: number;
}
function label(name: string) {
  return /^[a-zA-Z0-9 ._()+/-]{1,80}$/.test(name) && !sensitive(name) ? name : '[redacted]';
}

const messages: Record<Problem, string> = {
  authorization: 'Run HoverLearn: Authorize GitHub Copilot to connect.',
  unavailable: 'No matching model is available. Check Copilot access and model ID.',
  quota: 'Model access is blocked or a usage limit was reached. Check Copilot or try later.',
  network: 'Copilot could not complete the request. Check connectivity and try again.',
  timeout: 'The model took too long to respond.',
  rate: 'Requests are temporarily paused. Try again later.',
  invalid:
    'The response was incomplete, unsafe or unreadable. Choose a chat model or retry with less code.',
  sensitive: 'This target may contain a credential. Select unrelated code without private values.',
  tokens:
    'This prompt exceeds the model input limit. Select less code or choose a model with more input capacity.',
  context: 'Select code or place the cursor on an identifier.',
};
const restrictions = {
  trust: 'Explanations require a trusted workspace. Check Workspace Trust before continuing.',
  language:
    'This language is excluded or invalid. Check hoverlearn.languages in your user settings.',
  file: 'This file type or location is protected. Try a non-sensitive source file.',
  excluded: 'This path is blocked by hoverlearn.excludedPaths. Check your user settings.',
};
export class RestrictedTarget extends Error {
  constructor(reason: keyof typeof restrictions) {
    super(restrictions[reason]);
  }
}
export function isRetryable(error: unknown) {
  return (
    (error instanceof ExplanationError &&
      ['network', 'timeout', 'invalid', 'rate'].includes(error.problem)) ||
    (error instanceof ContextFailure && error.problem === 'worker')
  );
}
export function describe(error: unknown) {
  if (error instanceof ContextFailure || error instanceof RestrictedTarget) return error.message;
  return error instanceof ExplanationError
    ? messages[error.problem]
    : 'Request failed. Check HoverLearn settings and model access.';
}
export class Diagnostics {
  private readonly channel = vscode.window.createOutputChannel('HoverLearn', { log: true });
  private output?: vscode.OutputChannel;
  private last?: ResponseInfo;
  private errors: string[] = [];
  constructor(private readonly extension: vscode.Extension<unknown>) {}
  response(info: ResponseInfo) {
    this.last = info;
    if (info.fallback) this.report(new ExplanationError('invalid'));
  }
  snapshot(provider: AIProvider) {
    const model = provider.current();
    const last = this.last;
    const path = basename(this.extension.extensionPath);
    return [
      'HoverLearn Diagnostics',
      'Running version: ' + this.extension.packageJSON.version,
      'Installed extension path: ' + path,
      'Active formatter: ' + formatterVersion,
      'Provider: ' + label(provider.name),
      'Model: ' + (model ? label(model.name) : 'none'),
      'Authorization: ' + (model ? 'configured (connection not tested here)' : 'not connected'),
      'Last response source: ' + (last?.source ?? 'none'),
      'Structured validation: ' + (!last ? 'not run' : last.fallback ? 'failed' : 'passed'),
      'Fallback rendering: ' + (!last ? 'not run' : last.fallback ? 'yes' : 'no'),
      'Last response latency: ' + (last ? Math.round(last.latency) + ' ms' : 'none'),
      'Cache miss detected: ' +
        (last?.feedbackMs === undefined ? 'none' : last.feedbackMs.toFixed(2) + ' ms'),
      'Context extraction: ' + (last ? last.contextMs.toFixed(3) + ' ms' : 'none'),
      'AI request: ' +
        (last?.source === 'cache'
          ? 'skipped'
          : last?.aiMs === undefined
            ? 'none'
            : last.aiMs.toFixed(3) + ' ms'),
      'Formatting: ' + (last ? last.formatMs.toFixed(3) + ' ms' : 'none'),
      'Recent errors: ' + (this.errors.join(' | ') || 'none'),
    ].join('\n');
  }
  show(provider: AIProvider) {
    this.output ??= vscode.window.createOutputChannel('HoverLearn Diagnostics');
    const text = this.snapshot(provider);
    this.output.replace(text + '\n');
    this.output.show(true);
    return text;
  }
  report(error: unknown, interactive = false) {
    if (error instanceof vscode.CancellationError) return;
    const message = describe(error);
    this.errors = [...this.errors, message].slice(-3);
    this.channel.warn(message);
    if (interactive) void vscode.window.showWarningMessage('HoverLearn · ' + message);
  }
  timing(ms: number) {
    this.channel.debug('Explanation ready in ' + Math.round(ms) + ' ms.');
  }
  dispose() {
    this.output?.dispose();
    this.channel.dispose();
  }
}
