// source: split the 1 ms search allowance between queue work and applying the marker edits.
const FRAME_MS = 1 / 2;

export class SkyFlow {
  private leftMs = FRAME_MS;
  private jobs: { work: Generator; owner?: object }[] = [];

  constructor(private readonly dirty: () => void) {}

  get pending() { return !!this.jobs.length; }

  discard(owner: object) {
    this.jobs = this.jobs.filter(job => job.owner !== owner);
  }

  enqueue(work: Generator, owner?: object) {
    this.jobs.push({ work, owner });
    if (this.leftMs > 0) this.advance();
    else this.dirty();
  }

  frame() {
    this.leftMs = FRAME_MS;
    this.advance();
  }

  private advance() {
    if (!this.pending || this.leftMs <= 0) return;
    const start = performance.now(), deadline = start + this.leftMs;
    do {
      if (this.jobs[0]!.work.next().done) this.jobs.shift();
    } while (this.pending && performance.now() < deadline);
    this.leftMs -= performance.now() - start;
    this.dirty();
  }
}
