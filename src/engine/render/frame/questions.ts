import { failed, succeeded, type Result } from '../../../core/result';
import type { Inquiry } from './choice';

export interface PictureFault { kind: 'picture failed'; say: string }
export type PictureReply = Result<unknown, PictureFault>;

let nextQuestion = 0;

export class BareQuestions {
  private readonly waiting: { id: number; ask: Inquiry; sent?: true; tell(reply: PictureReply): void }[] = [];
  private closed?: PictureFault;
  constructor(private readonly wake: () => void) {}

  get next() {
    const question = this.waiting[0];
    return question?.sent ? undefined : question;
  }
  get awaiting() { return !!this.waiting.length; }
  sent(id: number) {
    const question = this.waiting[0];
    if (question?.id === id) question.sent = true;
  }

  ask(ask: Inquiry): Promise<PictureReply> {
    if (this.closed) return Promise.resolve(failed(this.closed));
    return new Promise(tell => {
      this.waiting.push({ id: ++nextQuestion, ask, tell });
      this.wake();
    });
  }

  answer(id: number, value: unknown) {
    if (this.waiting[0]?.id !== id) return;
    this.waiting.shift()?.tell(succeeded(value));
    this.wake();
  }

  close(say: string) {
    this.closed = { kind: 'picture failed', say };
    for (const question of this.waiting.splice(0)) question.tell(failed(this.closed));
  }
}
