/** Growing things as their axes, for whoever draws them in lines. */
import { jobKey, type JobSource } from '../jobs';
import type { AnyKind, Quat } from '../kind';
import type { Skeleton } from '../../makers/skeleton';

/** How a kind grows. `of`: what a thing or a piece of it grew from, the same record for the same form, and how it stands on the thing's axes. */
export interface Growing<R, P> { of(r: R, piece?: P): { from: object; size: number; turn: Quat } | null; grow(from: any): Skeleton }

export interface GrowAsk { kind: string; from: object }
/** One plant a job. The list of kinds is handed in, as for placing. */
export const growing = (kinds: readonly AnyKind[]): JobSource => ({ id: 'grow', jobs: { skeleton: { estimateMs: 500, run: ({ kind, from }: GrowAsk) => kinds.find(k => k.id === kind)!.grows!.grow(from) } } });
/** Kinds that show the same things share what grew. */
export const growAsk = (kind: AnyKind, from: object): GrowAsk => ({ kind: kind.with ?? kind.id, from });
export const growKey = (source: JobSource, ask: GrowAsk) => jobKey(source, 'skeleton', ask);
