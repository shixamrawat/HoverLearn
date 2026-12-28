import { reviewedPrompt } from '../ai/prompt';
import * as vscode from 'vscode';
import type { AIProvider } from '../ai/provider';
import type { CodeContext } from '../context/context';
import { extractGeneric } from '../context/generic';
import { rangeReader } from '../context/rangeReader';
import { allowedFile, excludedPath } from '../security/privacyGuard';
import { finalizeSelection, type SelectionPolicy } from '../security/finalize';
import type { RequestManager } from '../performance/requestManager';
import { parseResponse, type Explanation } from '../ai/response';
import { formatExplanation } from './markdownFormatter';

type Decision = 'approve' | 'cancel' | 'reselect';
export type ReviewUI = (destination: string, serialized: string) => Promise<Decision>;

// Modal detail is plain text. Paginate long JSON so the last line is reachable
// without relying on platform-specific native dialog scrolling.
export const showSelectionReview: ReviewUI = async (destination, serialized) => {
  const pages = serialized.match(/[\s\S]{1,720}/gu) ?? [];
  for (const [i, page] of pages.entries()) {
    const last = i === pages.length - 1;
    const action = { title: last ? 'Approve Once' : 'Next' };
    const reselect = { title: 'Reselect' };
    const choice = await vscode.window.showWarningMessage<vscode.MessageItem>(
      'Review code for ' + destination,
      {
        modal: true,
        detail:
          'Comment and literal detection is incomplete. Check for private data before sharing.\n\nFiltered context (' +
          (i + 1) +
          '/' +
          pages.length +
          ')\n' +
          page,
      },
      { title: 'Cancel', isCloseAffordance: true },
      reselect,
      action,
    );
    if (choice === reselect) return 'reselect';
    if (choice !== action) return 'cancel';
    if (last) return 'approve';
  }
  return 'cancel';
};

interface ReviewSession {
  editor: vscode.TextEditor;
  provider: Pick<AIProvider, 'id' | 'name' | 'current'> & Partial<Pick<AIProvider, 'onDidChange'>>;
  requests: RequestManager;
  token: vscode.CancellationToken;
  // The caller owns eligibility and increments revision on configuration, cache
  // or authorization changes, including changes that are later reversed.
  policy: () =>
    | (Pick<SelectionPolicy, 'excludedPaths' | 'maxContextSize' | 'includeKeywords'> & {
        revision: number;
      })
    | undefined;
  review?: ReviewUI;
  refresh?: boolean;
}

// Internal until the registration and consent migration in U08. The original
// selection and guards stay local. Approval is consumed within this invocation.
export async function reviewSelection(
  session: ReviewSession,
  mode: 'explicit' | 'hover' = 'explicit',
) {
  const { editor, token, provider, requests, review = showSelectionReview } = session;
  const doc = editor.document;
  const { version, languageId, uri } = doc;
  const selection = editor.selection;
  const policy = session.policy();
  if (
    !policy ||
    !vscode.workspace.isTrusted ||
    doc.isClosed ||
    token.isCancellationRequested ||
    editor !== vscode.window.activeTextEditor ||
    editor.selections.length !== 1 ||
    !allowedFile(uri.path, uri.scheme) ||
    excludedPath(uri.path, policy.excludedPaths)
  )
    return;
  const candidate = extractGeneric({
    source: rangeReader(doc),
    target: { start: doc.offsetAt(selection.start), end: doc.offsetAt(selection.end) },
    selection: true,
    includeComments: false,
    includeStringLiterals: false,
    includeKeywords: policy.includeKeywords,
    maxContextSize: policy.maxContextSize,
    metadata: { languageId, policyRevision: String(policy.revision), schemaVersion: 'review-v1' },
    cancellation: token,
  });
  if (candidate.state !== 'ok') return;
  const result = finalizeSelection(
    { ...policy, trusted: true, path: uri.path, scheme: uri.scheme, languageId },
    candidate.value.window,
    candidate.value,
  );
  if (result.state !== 'ok') return;
  if (mode === 'hover')
    return new vscode.MarkdownString().appendText(
      'Select code and run HoverLearn: Explain Selection to review it before sharing.',
    );
  const model = provider.current();
  if (!model) return;
  const modelId = model.id;
  const providerId = provider.id;
  const destination = provider.name + ' · ' + model.name;
  if (destination.length > 200 || /[\p{Cc}\p{Cf}]/u.test(destination)) return;
  const snapshot = JSON.stringify(policy);
  const { serialized } = result.value;
  const context: CodeContext = JSON.parse(serialized);
  const cancellation = new vscode.CancellationTokenSource();
  const cancel = () => cancellation.cancel();
  const listeners = [
    token.onCancellationRequested(cancel),
    vscode.window.onDidChangeActiveTextEditor(cancel),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (e.textEditor === editor && !editor.selection.isEqual(selection)) cancel();
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document === doc && doc.version !== version) cancel();
    }),
    vscode.workspace.onDidCloseTextDocument((d) => {
      if (d === doc) cancel();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('hoverlearn')) cancel();
    }),
  ];
  if (provider.onDidChange) listeners.push(provider.onDidChange(cancel));
  const current = () =>
    !token.isCancellationRequested &&
    !cancellation.token.isCancellationRequested &&
    vscode.workspace.isTrusted &&
    !doc.isClosed &&
    doc.version === version &&
    doc.languageId === languageId &&
    editor === vscode.window.activeTextEditor &&
    editor.document === doc &&
    editor.selections.length === 1 &&
    editor.selection.isEqual(selection) &&
    JSON.stringify(session.policy()) === snapshot &&
    provider.id === providerId &&
    provider.current()?.id === modelId &&
    provider.name + ' · ' + provider.current()?.name === destination;
  try {
    if (!current() || (await review(destination, serialized)) !== 'approve' || !current()) return;
    const raw = await requests.request(
      provider.id,
      model,
      reviewedPrompt(context, serialized),
      cancellation.token,
      0,
      {
        refresh: session.refresh,
        selectionText: candidate.value.window.target,
        isCurrent: current,
        validate: (answer) => JSON.stringify(parseResponse(answer, context)),
      },
    );
    if (!current()) return;
    const answer: Explanation = JSON.parse(raw);
    return answer.sections ? answer : formatExplanation(context, answer, provider.name);
  } catch (error) {
    if (!current() && error instanceof vscode.CancellationError) return;
    throw error;
  } finally {
    listeners.forEach((listener) => listener.dispose());
    cancellation.dispose();
  }
}
