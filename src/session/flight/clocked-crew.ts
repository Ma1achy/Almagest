import { answer } from '../../engine/run/jobs/crew';
import { jobKey, type Crew, type JobSource } from '../../engine/run/jobs/queue';

export const turn = () => new Promise<void>(done => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(null);
});

export class ClockedCrew implements Crew {
  readonly size: number;
  private readonly free: Float64Array;
  private readonly due: { atMs: number; tell(): void }[] = [];
  nowMs = 0;

  constructor(readonly hands: number, private readonly sources: readonly JobSource[], private readonly makers: Map<string, object>) {
    this.size = hands;
    this.free = new Float64Array(hands);
  }

  available() { return this.free.some(ms => ms <= this.nowMs); }

  run(source: string, job: string, data: unknown, estimateMs: number) {
    let hand = 0;
    for (let i = 1; i < this.hands; i++) if (this.free[i]! < this.free[hand]!) hand = i;
    const atMs = this.free[hand] = Math.max(this.nowMs, this.free[hand]!) + estimateMs;
    return new Promise<object>((yes, no) => {
      this.due.push({ atMs, tell: () => {
        const made = this.make(source, job, data);
        if ('made' in made) yes(structuredClone(made.made)); else no(new Error(made.error));
      } });
    });
  }

  private make(source: string, job: string, data: unknown) {
    const key = jobKey(this.sources.find(s => s.id === source)!, job, data), had = this.makers.get(key);
    if (had) return { made: had };
    const { reply } = answer(this.sources)({ id: 1, source, job, data });
    if ('made' in reply) this.makers.set(key, structuredClone(reply.made));
    return reply;
  }

  async until(ms: number) {
    for (;;) {
      this.due.sort((a, b) => a.atMs - b.atMs);
      const next = this.due[0];
      if (!next || next.atMs > ms) break;
      this.due.shift();
      this.nowMs = next.atMs;
      next.tell();
      await turn();
    }
    this.nowMs = ms;
  }

  stop() { this.due.length = 0; }
}
