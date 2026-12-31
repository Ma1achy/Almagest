import { failed, succeeded, type Result } from '../../../core/result';
import type { Inquiry } from './choice';

export interface PictureFault { kind: 'picture failed'; say: string }
export type PictureReply = Result<unknown, PictureFault>;

let nextQuestion = 0;

export class BareQuestions {
  private readonly waiting: { id: number; ask: Inquiry; sent?: true; tell(reply: PictureReply): void }[] = [];
  private closed?: PictureFault;
  constructor(private readonly wake: () => void) {}

  get next() { return this.waiting.find(question => !question.sent); }
  get last() { return this.waiting.at(-1); }
  get awaiting() { return !!this.waiting.length; }
  sent(id: number) {
    const question = this.waiting.find(one => one.id === id);
    if (question) question.sent = true;
  }

  ask(ask: Inquiry): Promise<PictureReply> {
    if (this.closed) return Promise.resolve(failed(this.closed));
    return new Promise(tell => {
      this.waiting.push({ id: ++nextQuestion, ask, tell });
      this.wake();
    });
  }

  answer(id: number, value: unknown) {
    const at = this.waiting.findIndex(one => one.id === id);
    if (at < 0) return;
    this.waiting.splice(at, 1)[0]!.tell(succeeded(value));
    this.wake();
  }

  close(say: string) {
    this.closed = { kind: 'picture failed', say };
    for (const question of this.waiting.splice(0)) question.tell(failed(this.closed));
  }
}
