import { failed, succeeded, type Result } from '../../../core/result';
import type { Inquiry } from './choice';

export type AsideAsk = Extract<Inquiry, { of: 'late' | 'survey' | 'held' }>;
export interface AsideRequest { readonly aside: number; readonly ask: AsideAsk }
export interface AsideFault { readonly kind: 'no answer' | 'not sent' | 'closed'; readonly say: string }

// source: ESTIMATE, a choice of the meadow took 300 ms on the crowded test Mac, and an answer waits for the one that runs
const HEARD_MS = 5000;

export class AsideQuestions {
  private readonly waiting = new Map<number, (told: Result<unknown, AsideFault>) => void>();
  private next = 0;

  ask(ask: AsideAsk, send: (request: AsideRequest) => Result<unknown, { kind: string }>, withinMs = HEARD_MS): Promise<Result<unknown, AsideFault>> {
    const aside = ++this.next;
    return new Promise(tell => {
      const timer = setTimeout(() => { this.end(aside, failed({ kind: 'no answer', say: `The frame worker gave no answer in ${withinMs / 1000} s, so what it alone knows is missing` })); }, withinMs);
      this.waiting.set(aside, told => { clearTimeout(timer); tell(told); });
      const sent = send({ aside, ask });
      if (!sent.ok) this.end(aside, failed({ kind: 'not sent', say: 'The question could not be sent to the frame worker' }));
    });
  }

  private end(aside: number, told: Result<unknown, AsideFault>) {
    const tell = this.waiting.get(aside);
    this.waiting.delete(aside);
    tell?.(told);
  }
  answer(aside: number, told: unknown) { this.end(aside, succeeded(told)); }
  close() { for (const aside of [...this.waiting.keys()]) this.end(aside, failed({ kind: 'closed', say: 'The picture was closed' })); }
}
