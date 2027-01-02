import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { WorldHost } from '../level/open-world';
import { waterPlan } from './requests';

export const notMade = (why: unknown): AnswerFault => ({ kind: 'not-loaded', face: 'waters', why: String(why) });
type Hands = ReturnType<NonNullable<WorldHost['jobs']>>;

// source: OURS, one pattern serves every sea, so idle hands make it before any is near; where one is near it is asked for as what the picture lacks
export class Pattern {
  made?: Answer<Float32Array<ArrayBuffer>>;
  private asked?: 'going' | 'screen';
  constructor(private readonly job: 'lace' | 'surf', private readonly wake: () => void) {}

  get late() { return this.asked === 'screen'; }

  ask(jobs: NonNullable<Hands>, reason: 'going' | 'screen', sizePx: number) {
    if (this.made || this.asked === 'screen' || this.asked === reason) return;
    this.asked = reason;
    heard(attemptAsync(() => jobs.request<Float32Array<ArrayBuffer>>(waterPlan, this.job, undefined, reason, undefined, () => sizePx), notMade).then(answer => {
      if (this.made) return;
      this.asked = undefined;
      this.made = answer;
      this.wake();
    }), 'The pattern of a sea could not be taken');
  }
}
