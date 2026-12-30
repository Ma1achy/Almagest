import { jobKey, type JobSource } from '../jobs/queue';
import type { AnyKind } from './kind';
import type { Quat } from '../../../core/physics/matter/types';
import { shownAt, type Skeleton } from '../../../makers/shared/skeleton/index';

export interface Growing<R, P> { of(r: R, piece?: P): { from: object; size: number; turn: Quat } | null; grow(from: object): Skeleton }

export interface GrowAsk { kind: string; from: object; fineM: number }
export interface Grown { ask: GrowAsk; skeleton: Skeleton; steps: readonly { errorM: number; lines: number }[] }
// source: measured 29 December 2026, eight at once hold 3 GB of the 4 GB a page and its workers share
const GROWERS = 5;
let turn = 0;
export const growing = (kinds: readonly AnyKind[]): JobSource => ({
  id: 'grow',
  jobs: { skeleton: { estimateMs: 500, keep: 'skeleton-1', remember: true, alone: () => 'growth ' + turn++ % GROWERS, run: (ask: GrowAsk): Grown => {
    const whole = kinds.find(k => k.id === ask.kind)!.grows!.grow(ask.from);
    return { ask, skeleton: shownAt(whole, ask.fineM), steps: whole.levels.map(({ errorM, radiiM }) => ({ errorM, lines: radiiM.length })) };
  } } } });
export const growAsk = (kind: AnyKind, from: object, fineM: number): GrowAsk => ({ kind: kind.with ?? kind.id, from, fineM });
export const growKey = (source: JobSource, ask: GrowAsk) => jobKey(source, 'skeleton', ask);
