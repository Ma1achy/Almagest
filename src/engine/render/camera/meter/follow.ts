import type { Seconds } from '../../../../core/units';

// source: auto-exposure-hist.wgsl FOLLOW_SECONDS, e0d9805e3
const FOLLOW_S: Seconds = 0.45;
// source: OURS, a page that has slept goes on where it was
const LONGEST_STEP_S: Seconds = 0.25;
// source: auto-exposure-hist.wgsl follow_light, a share within .004 of its aim is there
const THERE = 0.004;
// source: ESTIMATE, one picture gives way to the next in this time
export const PICTURE_EASE_S: Seconds = 0.6;

const near = (now: number, aim: number) => now === aim || Math.abs(now - aim) <= THERE * Math.max(Math.abs(aim), THERE);

// source: auto-exposure-hist.wgsl, the words in use and the words of the last reading
export const FOLLOWED: readonly (readonly [now: number, aim: number])[] = [[5, 13], [6, 14], [7, 15], [144, 145], [146, 147], [148, 149], [150, 151], [152, 153]];

export class Follow {
  private nowS = 0;
  private ranS?: Seconds;
  private light = '';
  private eye = '';
  private stands = false;
  private pictureS = 0;
  private changedRun = 0;
  private moves = false;
  private ownRun = false;
  private stuck = false;
  private before?: string;
  run = 0;

  /** A processor draws a frame in seconds: there it follows as far as that time asks, or no picture would ever settle. */
  constructor(private readonly longestStepS: Seconds = LONGEST_STEP_S) {}

  at(viewerS: Seconds, eye: string): void {
    this.nowS = viewerS;
    this.stands = eye === this.eye;
    this.eye = eye;
  }

  share(light: string): number {
    const stepS = this.ranS === undefined ? Infinity : Math.min(this.longestStepS, Math.max(0, this.nowS - this.ranS)), { stuck } = this;
    this.run++;
    this.ranS = this.nowS;
    this.pictureS = Math.max(0, this.pictureS - stepS);
    if (this.light !== light) this.changedRun = this.run;
    if (this.light !== light || !this.ownRun) this.moves = true;
    this.light = light;
    this.ownRun = this.stuck = false;
    return stuck ? 1 : 1 - Math.exp(-stepS / FOLLOW_S);
  }

  runsAgain(): void { this.ownRun = true; }

  told(run: number, state: Float32Array): void {
    if (run < this.changedRun) return;
    const read = FOLLOWED.map(([now, aim]) => [state[now]!, state[aim]!] as const), words = read.join();
    if (read.every(([now, aim]) => near(now, aim))) this.moves = false;
    else this.stuck = words === this.before;
    this.before = words;
  }
  unread(): void { this.moves = false; }

  changePicture(): void { this.pictureS = PICTURE_EASE_S; }
  get pictureBefore(): number {
    const left = this.pictureS / PICTURE_EASE_S;
    return left * left * (3 - 2 * left);
  }

  get following(): boolean { return this.moves || this.pictureS > 0; }
  get lags(): boolean { return this.stands && this.following; }
}
