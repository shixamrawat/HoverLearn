import { AsyncLocalStorage } from 'node:async_hooks';
import type { CancellationToken, Range, TextDocument } from 'vscode';

const commands = {
  symbols: 'vscode.executeDocumentSymbolProvider',
  definition: 'vscode.executeDefinitionProvider',
  signature: 'vscode.executeSignatureHelpProvider',
  legend: 'vscode.provideDocumentRangeSemanticTokensLegend',
  tokens: 'vscode.provideDocumentRangeSemanticTokens',
} as const;

type Receive = (value: unknown) => void;
type Kind = keyof typeof commands;
type Execute = (command: (typeof commands)[Kind], ...args: unknown[]) => Thenable<unknown>;
type Evidence = Partial<Record<Kind, unknown>>;
export interface EvidenceClock {
  now(): number;
  schedule(ms: number, callback: () => void): () => void;
}
const clock: EvidenceClock = {
  now: () => performance.now(),
  schedule(ms, callback) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
};

export interface Lookup {
  document: TextDocument;
  range: Range;
  intent: 'identifier' | 'argument' | 'classification';
  mode: 'explicit' | 'hover';
  dwellMs: number;
  token: CancellationToken;
  // The caller owns opt-in, document eligibility, policy and model revisions.
  eligible: () => boolean;
}

function plan({ intent, mode }: Lookup): Kind[] {
  switch (intent) {
    case 'classification':
      return ['legend', 'tokens'];
    case 'argument':
      return ['signature', 'definition'];
    case 'identifier':
      return mode === 'hover' ? ['definition'] : ['definition', 'symbols'];
    default:
      return [];
  }
}

// One runner per window. Only pending commands occupy slots, even after their
// original consumer stops waiting. No provider payload is retained on settlement.
export class EvidenceRunner {
  private readonly dispatch = new AsyncLocalStorage<boolean>();
  private readonly pending = new Map<string, Set<Receive>>();
  private readonly identities = new WeakMap<TextDocument, number>();
  private next = 0;
  constructor(
    private readonly execute: Execute,
    private readonly time: EvidenceClock = clock,
  ) {}

  private start(kind: Kind, lookup: Lookup) {
    const { document, range, mode } = lookup;
    let id = this.identities.get(document);
    if (!id) {
      id = ++this.next;
      this.identities.set(document, id);
    }
    const argument =
      kind === 'tokens'
        ? range
        : kind === 'definition' || kind === 'signature'
          ? range.start
          : undefined;
    const key = JSON.stringify([id, document.version, document.languageId, kind, argument]);
    const shared = this.pending.get(key);
    // Orphaned work retains its slot but cannot supply stale data to a later request.
    if (shared) return shared.size ? shared : undefined;
    // Reserve one complete two-command plan for an explicit selection.
    if (this.pending.size >= (mode === 'hover' ? 2 : 4)) return;
    const subscribers = new Set<Receive>();
    this.pending.set(key, subscribers);
    const work = this.dispatch.run(true, async () => {
      try {
        return await this.execute(commands[kind], document.uri, ...(argument ? [argument] : []));
      } catch {
        return undefined;
      }
    });
    void work.then((value) => {
      this.pending.delete(key);
      for (const receive of subscribers) receive(value);
      subscribers.clear();
    });
    return subscribers;
  }

  async collect(lookup: Lookup): Promise<Readonly<Evidence>> {
    const { document, mode, token, range } = lookup;
    const { version, languageId } = document;
    const ms = mode === 'hover' ? Math.min(40, lookup.dwellMs) : 150;
    if (this.dispatch.getStore() || !Number.isFinite(ms) || ms <= 0) return {};
    const deadline = this.time.now() + ms;
    const current = () =>
      !token.isCancellationRequested &&
      !document.isClosed &&
      document.version === version &&
      document.languageId === languageId &&
      lookup.eligible();
    if (!current() || !document.validateRange(range).isEqual(range)) return {};
    if (
      lookup.intent === 'classification' &&
      (range.isEmpty || document.offsetAt(range.end) - document.offsetAt(range.start) > 512)
    )
      return {};
    const detach: Array<() => void> = [];
    const results: Evidence = {};
    let stop: () => void = () => {};
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    const clear = this.time.schedule(ms, stop);
    const listener = token.onCancellationRequested(stop);
    try {
      const jobs: Promise<void>[] = [];
      for (const kind of plan(lookup)) {
        if (!current() || this.time.now() >= deadline) break;
        const subscribers = this.start(kind, lookup);
        if (!subscribers) continue;
        jobs.push(
          new Promise<void>((resolve) => {
            const receive: Receive = (value) => {
              if (value != null && this.time.now() < deadline) results[kind] = value;
              resolve();
            };
            subscribers.add(receive);
            detach.push(() => subscribers.delete(receive));
          }),
        );
      }
      await Promise.race([Promise.all(jobs), stopped]);
      if (!current()) return {};
      // A legend without matching data (or vice versa) is unusable.
      if (lookup.intent === 'classification' && (!results.legend || !results.tokens)) return {};
      return Object.freeze({ ...results });
    } finally {
      for (const unsubscribe of detach) unsubscribe();
      clear();
      listener.dispose();
    }
  }
}
