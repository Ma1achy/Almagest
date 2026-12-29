import type { Answer } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { SystemDate } from './dated';

interface Reading<T> {
  readonly moment: Moment;
  readonly ready: Promise<Answer<T>>;
  answer?: Answer<T>;
}

export class SystemReading<T = SystemDate> {
  private reading?: Reading<T>;

  at(moment: Moment, read: () => Promise<Answer<T>>, tell: (answer: Answer<T>) => void) {
    if (this.reading?.moment !== moment) {
      const ready = read().then(answer => {
        if (this.reading?.ready === ready) {
          this.reading.answer = answer;
          tell(answer);
        }
        return answer;
      });
      this.reading = { moment, ready };
    }
    return this.reading.answer;
  }

  get ready() { return this.reading?.ready; }
  clear() { this.reading = undefined; }
}
