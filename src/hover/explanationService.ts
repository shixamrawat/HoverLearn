import * as vscode from 'vscode';
import { languageAllowed, type Options } from '../configuration';
import { AIProvider, ExplanationError } from '../ai/provider';
import { parseResponse, Explanation } from '../ai/response';
import { formatExplanation } from './markdownFormatter';
import { identifierPrompt, promptFor, reviewedPrompt } from '../ai/prompt';
import { allowedFile, excludedPath } from '../security/privacyGuard';
import { RequestManager } from '../performance/requestManager';
import { RestrictedTarget, type Diagnostics } from '../diagnostics';
import { supportsBabel } from '../context/language';
import {
  genericTarget,
  watchSelection,
  showSelectionReview,
  type ReviewUI,
} from './selectionReview';
import { ContextFailure, type CodeContext } from '../context/context';
import { documentSource } from '../context/contextExtractor';
import { extractionMetadata, WorkerAdapter } from '../context/workerAdapter';

export { excludedPath };

export class ExplanationService {
  private readonly extractor = new WorkerAdapter();
  private readonly requests: RequestManager;
  private readonly change: vscode.Disposable;
  private epoch = 0;
  private readonly automatic = new Set<vscode.CancellationTokenSource>();
  private explicit = 0;

  constructor(
    readonly provider: AIProvider,
    readonly options: Options,
    private readonly diagnostics?: Pick<Diagnostics, 'response'>,
    private readonly review: ReviewUI = showSelectionReview,
  ) {
    this.requests = new RequestManager(options);
    this.change = provider.onDidChange(() => this.clear());
  }

  async explain(
    doc: vscode.TextDocument,
    range: vscode.Range,
    selection: false,
    token: vscode.CancellationToken,
  ): Promise<vscode.MarkdownString | undefined>;
  async explain(
    doc: vscode.TextDocument,
    range: vscode.Range,
    selection: true,
    token: vscode.CancellationToken,
    refresh?: boolean,
  ): Promise<vscode.MarkdownString | Explanation | undefined>;
  async explain(
    doc: vscode.TextDocument,
    range: vscode.Range,
    selection: boolean,
    token: vscode.CancellationToken,
    refresh = false,
  ) {
    const started = performance.now();
    const options = this.options;
    if (
      token.isCancellationRequested ||
      doc.isClosed ||
      (!selection && (!options.enabled || this.explicit > 0))
    )
      return;
    const blocked = !vscode.workspace.isTrusted
      ? 'trust'
      : !languageAllowed(options, doc.languageId)
        ? 'language'
        : !allowedFile(doc.uri.path, doc.uri.scheme)
          ? 'file'
          : excludedPath(doc.uri.path, options.excludedPaths)
            ? 'excluded'
            : undefined;
    if (blocked) {
      if (selection) throw new RestrictedTarget(blocked);
      return;
    }
    const model = this.provider.current();
    if (!model) {
      if (selection) throw new ExplanationError('authorization');
      return;
    }
    const epoch = this.epoch;
    const { version, languageId } = doc;
    const providerId = this.provider.id;
    const destination = this.provider.name + ' · ' + model.name;
    const source = new vscode.CancellationTokenSource();
    if (selection) {
      this.explicit++;
      for (const hover of this.automatic) hover.cancel();
    } else this.automatic.add(source);
    let loading: vscode.Disposable | undefined;
    let missAt: number | undefined;
    const cancel = () => source.cancel();
    const listeners = [
      token.onCancellationRequested(cancel),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document === doc && doc.version !== version) cancel();
      }),
      vscode.workspace.onDidCloseTextDocument((d) => {
        if (d === doc) cancel();
      }),
    ];
    const automaticIdentifier =
      !selection && !supportsBabel(languageId) && options.automaticIdentifiers;
    let selectionCurrent: (() => boolean) | undefined;
    const stale = () =>
      source.token.isCancellationRequested ||
      epoch !== this.epoch ||
      doc.isClosed ||
      doc.version !== version ||
      doc.languageId !== languageId ||
      !vscode.workspace.isTrusted ||
      (automaticIdentifier &&
        (!options.enabled ||
          !options.automaticIdentifiers ||
          !languageAllowed(options, languageId) ||
          !vscode.window.visibleTextEditors.some((e) => e.document === doc))) ||
      this.provider.id !== providerId ||
      this.provider.current()?.id !== model.id ||
      (selectionCurrent !== undefined &&
        (!selectionCurrent() ||
          this.provider.name + ' · ' + this.provider.current()?.name !== destination));
    try {
      const extracting = performance.now();
      let context: CodeContext;
      let prompt: string;
      if (!supportsBabel(languageId)) {
        const payload = genericTarget(doc, range, options, source.token, automaticIdentifier);
        if (!payload) return;
        if (!selection && !automaticIdentifier)
          return new vscode.MarkdownString().appendText(
            'Run HoverLearn: Enable Automatic Hovers for All Languages, or use Explain Selection to review code before sharing.',
          );
        context = payload.context;
        if (payload.kind === 'identifier') {
          if (stale()) return;
          prompt = identifierPrompt(context, options.detailLevel);
        } else {
          selectionCurrent = watchSelection(doc, range, refresh, cancel, listeners);
          if (destination.length > 200 || /[\p{Cc}\p{Cf}]/u.test(destination))
            throw new ExplanationError('authorization');
          if (
            stale() ||
            (await this.review(destination, payload.serialized)) !== 'approve' ||
            stale()
          )
            throw new vscode.CancellationError();
          prompt = reviewedPrompt(context, payload.serialized, options.detailLevel);
        }
      } else {
        const result = await this.extractor.extract({
          source: documentSource(doc),
          target: {
            start: doc.offsetAt(range.start),
            end: doc.offsetAt(range.end),
          },
          selection,
          includeComments: options.includeComments,
          includeKeywords: options.includeKeywords,
          includeStringLiterals: options.includeStringLiterals,
          maxContextSize: options.maxContextSize,
          metadata: extractionMetadata(doc.languageId),
          cancellation: source.token,
        });
        if (result.state !== 'ok') {
          if (selection && !stale()) {
            if (result.problem) throw new ContextFailure(result.problem);
            if (result.state === 'unavailable' && result.reason === 'timeout')
              throw new ContextFailure('worker');
          }
          return;
        }
        if (stale()) return;
        context = result.value.context;
        prompt = promptFor(context, options.detailLevel);
      }
      const contextMs = performance.now() - extracting;
      // Parse during the intentional dwell time. Cached answers skip it entirely.
      const wait = selection ? 0 : Math.max(0, options.hoverDelay - (performance.now() - started));
      let cached = false;
      let aiMs: number | undefined;
      let fallback = false;
      let answer: Explanation;
      try {
        const result = await this.requests.request(
          this.provider.id,
          model,
          prompt,
          source.token,
          wait,
          {
            refresh,
            isCurrent: () => !stale(),
            selectionText: selection ? doc.getText(range) : undefined,
            onMiss: () => {
              missAt = performance.now();
              if (!selection)
                loading = vscode.window.setStatusBarMessage(
                  '$(sync~spin) HoverLearn · Explaining…',
                );
            },
            onWait: (ms) => {
              loading = vscode.window.setStatusBarMessage(
                '$(clock) HoverLearn · Waiting up to ' +
                  Math.ceil(ms / 1000) +
                  's for request capacity',
                ms,
              );
            },
            validate: (raw) => JSON.stringify(parseResponse(raw, context)),
            onResult: (origin, duration) => {
              cached = origin === 'cache';
              aiMs = duration;
            },
          },
        );
        answer = JSON.parse(result) as Explanation;
      } catch (error) {
        if (selection || !(error instanceof ExplanationError) || error.problem !== 'invalid')
          throw error;
        // Never render or cache raw malformed model content.
        fallback = true;
        answer = {
          library: '',
          context: '',
          explanation: 'No validated explanation is available. Try hovering again.',
          example: '',
        };
      }
      if (stale()) return;
      const formatting = performance.now();
      const markdown = answer.sections
        ? answer
        : formatExplanation(context, answer, this.provider.name);
      this.diagnostics?.response({
        source: cached ? 'cache' : 'live AI',
        contextMs,
        feedbackMs: missAt === undefined ? undefined : missAt - started,
        aiMs,
        formatMs: performance.now() - formatting,
        fallback,
        latency: performance.now() - started,
      });
      return markdown;
    } catch (error) {
      if (!selection && (error instanceof ContextFailure || error instanceof RestrictedTarget))
        return;
      throw error;
    } finally {
      loading?.dispose();
      if (selection) this.explicit--;
      else this.automatic.delete(source);
      listeners.forEach((d) => d.dispose());
      source.dispose();
    }
  }
  clear() {
    this.epoch++;
    this.requests.clear();
    this.extractor.dispose();
  }
  dispose() {
    this.change.dispose();
    this.clear();
  }
}
