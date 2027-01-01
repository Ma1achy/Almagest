import { failed, succeeded, type Result } from '../../../core/result';
import type { Inquiry } from './choice';

export type AsideAsk = Extract<Inquiry, { of: 'late' | 'survey' | 'held' }>;
export interface AsideRequest { readonly aside: number; readonly ask: AsideAsk }
export interface AsideFault { readonly kind: 'not sent' | 'closed'; readonly say: string }

export class AsideQuestions {
  private readonly waiting = new Map<number, (told: Result<unknown, AsideFault>) => void>();
  private next = 0;

  ask(ask: AsideAsk, send: (request: AsideRequest) => Result<unknown, { kind: string }>): Promise<Result<unknown, AsideFault>> {
    const aside = ++this.next;
    return new Promise(tell => {
      this.waiting.set(aside, tell);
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
