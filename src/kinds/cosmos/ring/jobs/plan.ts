import type { Plan } from '../../../../engine/run/jobs/queue';
import type { BallLight } from '../../../../engine/simulate/light/ball-reflection';
import { SLICE_MS } from '../../../../makers/cosmos/galaxy/slices';
import type { Fine } from '../book';
import type { RingJob } from './work';

export interface BookAsk { readonly address: string; readonly revision: string; readonly input: RingJob }
export interface RungAsk extends BookAsk { readonly sheet: number; readonly sun: number; readonly face: 0 | 1; readonly rung: number }
export interface FinerAsk extends BookAsk { readonly first: number; readonly long: number; readonly across: number; readonly lit: Fine['lit'] }
export interface ExchangeAsk extends BookAsk {
  readonly look: string; readonly light: BallLight; readonly inv: number; readonly wideRad: number; readonly sine: number;
}

const hand = ({ address }: BookAsk) => 'ring ' + address;
const key = ({ address, revision }: BookAsk) => JSON.stringify([address, revision]);

// source: tools/perf/arrivals.test.ts, Saturn book; lighting estimates are provisional pending a timeline run
export const ringPlan = { id: 'ring', jobs: {
  rings: { estimateMs: 400, keep: 'rings-1', sliceMs: () => SLICE_MS, first: true, alone: hand, key },
  starlight: { estimateMs: 25, keep: 'ring-starlight-1', first: true, alone: hand, key: (ask: RungAsk) => JSON.stringify([key(ask), ask.sheet, ask.sun, ask.face, ask.rung]) },
  ringlets: { estimateMs: 120, keep: 'ringlets-1', sliceMs: () => SLICE_MS, alone: hand, key: (ask: FinerAsk) => JSON.stringify([key(ask), ask.first, ask.long, ask.across, ask.lit]) },
  // source: OURS, the light the ball sends is part of the question, for it changes with the bands and the star and the name of the look tells neither
  exchange: { estimateMs: 400, keep: 'ring-exchange-1', sliceMs: () => SLICE_MS, alone: hand, key: (ask: ExchangeAsk) => JSON.stringify([key(ask), ask.look, ask.inv, ask.light, ask.wideRad, ask.sine]) },
} } satisfies Plan;
