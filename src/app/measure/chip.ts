// When a run may use the real graphics chip, which others share. These are checks, not advice: the runner asks before each stage
// and stops at the first no. Order: every piece alone at a quarter of the size, at half, at the full size; whole frames only after
// that, ten of them first, then a look, then the run.
import type { State } from './frame/contention';

export type Pace = 'paced' | 'whole';
export type Stage = 'quarter' | 'half' | 'full' | 'first-ten' | 'run';
export const STAGES: readonly Stage[] = ['quarter', 'half', 'full', 'first-ten', 'run'];
export const SCALE: Record<Stage, number> = { quarter: .25, half: .5, full: 1, 'first-ten': 1, run: 1 };
export const LIMITS = { pieceMs: 100, frameMs: 250, stopMs: 400, sharedFrames: 60, sharedRestMs: 1000 } as const;

export interface StageRecord { stage: Stage; key: string; dearestPieceMs: number; frameMs: number; /** After the first ten: a person's word that it looked right. */ seen?: boolean }
export interface Ask {
  stage: Stage;
  /** Same scene, size, build and commit: what was measured before holds for nothing else. */
  key: string;
  before: readonly StageRecord[];
  /** Whole frames are agreed for this very run (GPU_WHOLE_FRAMES holds the run's key). */
  agreed: string | null;
  chip: State;
  /** What is wanted: absolute numbers, or one version against another. */
  want: 'numbers' | 'compare' | 'counters' | 'pictures';
  framesInABlock: number; restMs: number;
}
/** `slack` widens the time limits for a rehearsal on the processor; it is 1 on a chip. */
export function mayRun(a: Ask, slack = 1): { pace: Pace; stopMs: number } {
  const pieceMs = LIMITS.pieceMs * slack, frameMs = LIMITS.frameMs * slack, stopMs = LIMITS.stopMs * slack;
  const no = (why: string): never => { throw Error(`not run: ${why}`); };
  const whole = a.stage === 'first-ten' || a.stage === 'run', have = (s: Stage) => a.before.filter(r => r.key === a.key && r.stage === s).at(-1);
  for (const s of STAGES.slice(0, STAGES.indexOf(a.stage))) if (!have(s)) no(`stage '${s}' is not on record for ${a.key}`);
  if (!whole) {
    const last = have(a.stage === 'half' ? 'quarter' : 'half');
    // Four times the pixels, at most four times the time.
    if (a.stage !== 'quarter' && last && 4 * last.dearestPieceMs > pieceMs) no(`a piece took ${last.dearestPieceMs} ms at the size before, so up to ${4 * last.dearestPieceMs} ms here; limit ${pieceMs}`);
    return { pace: 'paced', stopMs };
  }
  if (a.agreed !== a.key) no(`whole frames are not agreed for ${a.key}`);
  const full = have('full')!;
  if (full.dearestPieceMs > pieceMs) no(`a piece took ${full.dearestPieceMs} ms, limit ${pieceMs}`);
  if (full.frameMs > frameMs) no(`the pieces of a frame took ${full.frameMs} ms together, limit ${frameMs}`);
  if (a.stage === 'run' && !have('first-ten')!.seen) no('nobody has looked at the first ten frames yet');
  if (a.stage === 'run' && a.chip !== 'clean') {
    if (a.want === 'numbers') no(`the chip is ${a.chip}: absolute times wait for a free chip`);
    if (a.framesInABlock > LIMITS.sharedFrames || a.restMs < LIMITS.sharedRestMs) no(`on a shared chip a block has at most ${LIMITS.sharedFrames} frames and a rest of ${LIMITS.sharedRestMs} ms`);
  }
  return { pace: 'whole', stopMs };
}
