import { supportsBabel } from './language';
import type { CodeContext, ContextProblem } from './context';
import { ContextExtractor, type LegacyFailure } from './contextExtractor';
import type { Candidate, ExtractionRequest, Extractor, Outcome } from './contracts';

export { extractionMetadata } from './contextExtractor';

export interface WorkerCandidate extends Candidate {
  readonly context: CodeContext;
}

export type WorkerOutcome = Outcome<WorkerCandidate> & {
  readonly problem?: ContextProblem;
};

export function mapLegacyFailure(failure: LegacyFailure): WorkerOutcome {
  switch (failure) {
    case 'document':
      return { state: 'blocked', reason: 'policy', problem: failure };
    case 'sensitive':
    case 'masked':
    case 'limit':
    case 'target':
      return { state: 'blocked', reason: failure, problem: failure };
    case 'syntax':
    case 'worker':
      return { state: 'unavailable', reason: failure, problem: failure };
    case 'timeout':
      return { state: 'unavailable', reason: 'timeout' };
    case 'cancelled':
      return { state: 'cancelled' };
    case 'empty':
      // An ambiguous legacy undefined is not evidence that fallback is safe.
      return { state: 'blocked', reason: 'policy' };
  }
}

export class WorkerAdapter implements Extractor {
  constructor(private readonly extractor: ContextExtractor = new ContextExtractor()) {}

  async extract(request: ExtractionRequest): Promise<WorkerOutcome> {
    if (request.cancellation?.isCancellationRequested) return { state: 'cancelled' };
    if (!supportsBabel(request.metadata.languageId))
      return { state: 'unavailable', reason: 'unsupported' };
    const result = await this.extractor.extractDetailed(request);
    if (result.context) {
      const context = result.context;
      const span = { start: request.target.start, end: request.target.end };
      return {
        state: 'ok',
        value: {
          target: span,
          mode: context.mode ?? (request.selection ? 'explicit' : 'hover'),
          coverage: 'classified',
          masks: [],
          facts: [{ origin: 'babel', kind: 'role', span, value: context.role }],
          context,
        },
      };
    }
    return mapLegacyFailure(result.failure ?? 'empty');
  }

  dispose() {
    this.extractor.dispose();
  }
}
