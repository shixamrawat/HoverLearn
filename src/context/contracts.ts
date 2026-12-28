export type Span = { readonly start: number; readonly end: number };

export type FactOrigin = 'text' | 'babel' | 'editor' | 'tree-sitter';
export type FactKind = 'role' | 'scope' | 'signature' | 'binding' | 'token' | 'import';

export interface Fact {
  readonly origin: FactOrigin;
  readonly kind: FactKind;
  readonly span: Span;
  readonly value: string;
}

export type UnavailableReason = 'unsupported' | 'syntax' | 'timeout' | 'worker';
export type BlockedReason = 'policy' | 'sensitive' | 'masked' | 'limit' | 'target';

export type Outcome<T> =
  | { readonly state: 'ok'; readonly value: T }
  | { readonly state: 'unavailable'; readonly reason: UnavailableReason }
  | { readonly state: 'blocked'; readonly reason: BlockedReason }
  | { readonly state: 'cancelled' };

export type CandidateMode = 'hover' | 'explicit' | 'walkthrough';
export type CandidateCoverage = 'classified' | 'uncertain';

export interface Candidate {
  readonly target: Span;
  readonly mode: CandidateMode;
  readonly coverage: CandidateCoverage;
  readonly masks: readonly Span[];
  readonly facts: readonly Fact[];
}

export interface ExtractionSource {
  readonly version: number;
  readonly lineCount: number;
  readonly length: number;
  read(start: number, end: number): string;
}

export interface ExtractionMetadata {
  readonly languageId: string;
  readonly policyRevision: string;
  readonly schemaVersion: string;
}

export interface CancellationSignal {
  readonly isCancellationRequested: boolean;
  onCancellationRequested(listener: () => void): { dispose(): void };
}

export interface ExtractionRequest {
  readonly source: ExtractionSource;
  readonly target: Span;
  readonly selection: boolean;
  readonly includeComments: boolean;
  readonly includeKeywords: boolean;
  readonly includeStringLiterals: boolean;
  readonly maxContextSize: number;
  readonly metadata: ExtractionMetadata;
  readonly cancellation?: CancellationSignal;
}

export interface Extractor {
  extract(request: ExtractionRequest): Promise<Outcome<Candidate>>;
}

export function isFallbackEligible(outcome: Outcome<unknown>): boolean {
  return outcome.state === 'unavailable';
}

export async function runExtractors(
  adapters: readonly Extractor[],
  request: ExtractionRequest,
): Promise<Outcome<Candidate>> {
  if (request.cancellation?.isCancellationRequested) return { state: 'cancelled' };
  let outcome: Outcome<Candidate> = { state: 'unavailable', reason: 'unsupported' };
  for (const adapter of adapters) {
    if (request.cancellation?.isCancellationRequested) return { state: 'cancelled' };
    try {
      outcome = await adapter.extract(request);
    } catch {
      // Adapter failures are ambiguous, so they fail closed and never trigger another adapter.
      return { state: 'blocked', reason: 'policy' };
    }
    if (request.cancellation?.isCancellationRequested) return { state: 'cancelled' };
    if (!isFallbackEligible(outcome)) return outcome;
  }
  return outcome;
}
