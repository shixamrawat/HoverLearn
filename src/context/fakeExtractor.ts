import type { Candidate, ExtractionRequest, Extractor, Outcome } from './contracts';

export class FakeExtractor implements Extractor {
  calls = 0;
  lastRequest?: ExtractionRequest;

  constructor(private readonly outcome: Outcome<Candidate>) {}

  async extract(request: ExtractionRequest): Promise<Outcome<Candidate>> {
    this.calls++;
    this.lastRequest = request;
    return this.outcome;
  }
}
