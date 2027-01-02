import { jobTimes } from '../jobs/measure';

export interface Span { lane: string; name: string; startMs: number; ms: number }
export const KEPT_SPANS = 512;

export class SpanLog {
  private readonly held: Span[] = [];
  private total = 0;
  get count() { return this.total; }
  note(span: Span) { this.held[this.total++ % KEPT_SPANS] = span; }
  since(seen: number) {
    const spans: Span[] = [];
    for (let i = Math.max(seen, this.total - KEPT_SPANS); i < this.total; i++) spans.push(this.held[i % KEPT_SPANS]!);
    return { spans, seen: this.total };
  }
}
export const spanLog = new SpanLog();
jobTimes.log = spanLog;
