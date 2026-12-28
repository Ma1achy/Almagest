import { failed, succeeded, type Result } from '../../core/result';
import type { State } from './frame/contention.dev';

export type Pace = 'paced' | 'whole';
export type Stage = 'quarter' | 'half' | 'full' | 'first-ten' | 'run';
export const STAGES: readonly Stage[] = ['quarter', 'half', 'full', 'first-ten', 'run'];
export const SCALE: Record<Stage, number> = { quarter: .25, half: .5, full: 1, 'first-ten': 1, run: 1 };
export const LIMITS = { pieceMs: 100, frameMs: 250, stopMs: 400, sharedFrames: 60, sharedRestMs: 1000 } as const;

export interface StageRecord { stage: Stage; key: string; dearestPieceMs: number; frameMs: number;   seen?: boolean }
export interface Ask {
  stage: Stage;
  key: string;
  before: readonly StageRecord[];
  agreed: string | null;
  chip: State;
  want: 'numbers' | 'compare' | 'counters' | 'pictures';
  framesInABlock: number; restMs: number;
}
type Refusal = { kind: 'refused'; stage: Stage; key: string; message: string };
export function mayRun(a: Ask, slack = 1): Result<{ pace: Pace; stopMs: number }, Refusal> {
  const pieceMs = LIMITS.pieceMs * slack, frameMs = LIMITS.frameMs * slack, stopMs = LIMITS.stopMs * slack;
  const no = (why: string): Result<never, Refusal> => failed({ kind: 'refused', stage: a.stage, key: a.key, message: 'not run: ' + why });
  const whole = a.stage === 'first-ten' || a.stage === 'run', have = (s: Stage) => a.before.filter(r => r.key === a.key && r.stage === s).at(-1);
  for (const s of STAGES.slice(0, STAGES.indexOf(a.stage))) if (!have(s)) return no(`stage '${s}' is not on record for ${a.key}`);
  if (!whole) {
    const last = have(a.stage === 'half' ? 'quarter' : 'half');
    if (a.stage !== 'quarter' && last && 4 * last.dearestPieceMs > pieceMs) return no(`a piece took ${last.dearestPieceMs} ms at the size before, so up to ${4 * last.dearestPieceMs} ms here; limit ${pieceMs}`);
    return succeeded({ pace: 'paced', stopMs });
  }
  if (a.agreed !== a.key) return no(`whole frames are not agreed for ${a.key}`);
  const full = have('full')!;
  if (full.dearestPieceMs > pieceMs) return no(`a piece took ${full.dearestPieceMs} ms, limit ${pieceMs}`);
  if (full.frameMs > frameMs) return no(`the pieces of a frame took ${full.frameMs} ms together, limit ${frameMs}`);
  if (a.stage === 'run' && !have('first-ten')!.seen) return no('nobody has looked at the first ten frames yet');
  if (a.stage === 'run' && a.chip !== 'clean') {
    if (a.want === 'numbers') return no(`the chip is ${a.chip}: absolute times wait for a free chip`);
    if (a.framesInABlock > LIMITS.sharedFrames || a.restMs < LIMITS.sharedRestMs) return no(`on a shared chip a block has at most ${LIMITS.sharedFrames} frames and a rest of ${LIMITS.sharedRestMs} ms`);
  }
  return succeeded({ pace: 'whole', stopMs });
}
