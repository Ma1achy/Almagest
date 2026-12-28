import { failed, succeeded, type Result } from '../../../core/result';
import type { Inquiry } from './choice';

export interface PictureFault { kind: 'picture failed'; say: string }
export type PictureReply = Result<unknown, PictureFault>;

export class BareQuestions {
  private readonly waiting: { ask: Inquiry; tell(reply: PictureReply): void }[] = [];
  private closed?: PictureFault;
  constructor(private readonly wake: () => void) {}

  get next() { return this.waiting[0]?.ask; }

  ask(ask: Inquiry): Promise<PictureReply> {
    if (this.closed) return Promise.resolve(failed(this.closed));
    return new Promise(tell => {
      this.waiting.push({ ask, tell });
      this.wake();
    });
  }

  answer(value: unknown) {
    this.waiting.shift()?.tell(succeeded(value));
  }

  close(say: string) {
    this.closed = { kind: 'picture failed', say };
    for (const question of this.waiting.splice(0)) question.tell(failed(this.closed));
  }
}
