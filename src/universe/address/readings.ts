import { attemptAsync, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import { SECOND, type Moment } from '../time/clock';
import type { Answer, AnswerFault, Face, FaceFault, PlaceAsked } from './faces';
import { touches } from './place-key';

export class DatedReading<T> {
  private stands?: { readonly moment: Moment; readonly answer: Answer<T> };
  private underWay?: Promise<void>;
  private wanted?: { readonly moment: Moment; ask(): Promise<Answer<T>>; tell(answer: Answer<T>): void };
  private stale = false;
  private turn = 0;

  constructor(private readonly lasts: Moment = 0n) {}

  private holds(moment: Moment) {
    if (!this.stands || this.stale) return false;
    const apart = moment - this.stands.moment;
    return (apart < 0n ? -apart : apart) <= this.lasts;
  }

  private async follow() {
    const { turn } = this;
    for (;;) {
      const next = this.wanted!;
      this.stale = false;
      const answer = await next.ask();
      if (this.turn !== turn) return;
      this.stands = { moment: next.moment, answer };
      const { moment, tell } = this.wanted!, done = this.holds(moment);
      if (done) this.underWay = undefined;
      tell(answer);
      if (done) return;
    }
  }

  at(moment: Moment, ask: () => Promise<Answer<T>>, tell: (answer: Answer<T>) => void): Answer<T> | undefined {
    this.wanted = { moment, ask, tell };
    if (!this.underWay && !this.holds(moment)) {
      this.underWay = this.follow();
      heard(this.underWay, 'A dated reading');
    }
    return this.stands?.answer;
  }

  get answer() { return this.stands?.answer; }
  get moment() { return this.stands?.moment; }
  get late() { return !!this.underWay || !!this.wanted && !this.holds(this.wanted.moment); }
  get ready() { return Promise.resolve(this.underWay).then(() => this.stands?.answer); }
  renew() { this.stale = true; }
  clear() { this.stands = this.wanted = this.underWay = undefined; this.stale = false; this.turn++; }
}

// source: the Sun crosses its own half degree in two minutes; in this time its shadows turn by a hundredth of that
export const DAYLIGHT_LASTS: Moment = SECOND;

export type Watch = (face: Pick<Face<unknown>, 'moved'>) => void;

export interface ReadingLaw<T, Asked extends PlaceAsked = PlaceAsked> {
  readonly face: string;
  readonly lasts?: Moment;
  within?(asked: Asked): string;
  read(asked: Asked, watch: Watch): Promise<Answer<T>>;
  wake(): void;
}

export class Readings<T, Asked extends PlaceAsked = PlaceAsked> {
  private readonly held = new Map<string, { readonly reading: DatedReading<T>; readonly within: string; used: boolean }>();
  private readonly watched = new Map<object, (() => void) | undefined>();

  constructor(private readonly law: ReadingLaw<T, Asked>) {}

  private readonly watch: Watch = face => {
    if (this.watched.has(face)) return;
    this.watched.set(face, face.moved?.(moved => {
      for (const { reading, within } of this.held.values()) if (touches(moved, within)) reading.renew();
      this.law.wake();
    }));
  };

  at(asked: Asked): Answer<T> | undefined {
    const { address, moment } = asked, { law } = this;
    let row = this.held.get(address);
    if (!row) this.held.set(address, row = { reading: new DatedReading(law.lasts), within: law.within?.(asked) ?? address, used: true });
    row.used = true;
    return row.reading.at(moment, async () => {
      const read = await attemptAsync(() => law.read(asked, this.watch), (why): AnswerFault => ({ kind: 'not-loaded', face: law.face, why: String(why) }));
      return read.ok ? read.value : read;
    }, () => law.wake());
  }

  begin(shown = true) {
    for (const [address, row] of this.held) {
      if (!shown || !row.used) { row.reading.clear(); this.held.delete(address); }
      row.used = false;
    }
  }

  peek(address: string) { return this.held.get(address)?.reading.answer; }
  private get used() { return [...this.held].filter(([, { used }]) => used); }
  get late() { return this.used.filter(([, { reading }]) => reading.late).map(([address]) => address); }
  get faults(): (readonly [address: string, fault: AnswerFault])[] {
    return this.used.flatMap(([address, { reading }]) => reading.answer && !reading.answer.ok && reading.answer.error.kind !== 'nothing-there' ? [[address, reading.answer.error] as const] : []);
  }

  clear() {
    this.begin(false);
    for (const stop of this.watched.values()) stop?.();
    this.watched.clear();
  }
}

export async function readFace<T>(taken: Promise<Result<Face<T>, FaceFault>>, asked: PlaceAsked, watch: Watch): Promise<Answer<T>> {
  const face = await taken;
  if (!face.ok) return face;
  watch(face.value);
  return face.value.of(asked);
}
