import { failed, succeeded } from '../../../../core/result';
import { arraysOf } from '../../../../engine/run/memory/buffers';
import { atTheEnd } from '../../../../core/workers/steps';
import type { SkyAirStrip, SkyBand, SkyClimate, SkySeen } from '../../../../engine/render/volume/clouds/gives';
import type { Vector3 } from '../../../../core/math/vec';
import type { Answer } from '../../../../universe/address/faces';
import { weatherCore, type Core } from '../core';
import { layRange, type Range } from './bands';
import { joinAir } from './globe';
import { broadly, flow, openGlobe } from './maker';
import type { PagePlan } from './plan';
import { footprint, trace, useTraces, type Traces } from './traces';

export type Air = SkyAirStrip & SkyClimate;
export interface Piece {
  readonly key: string;
  readonly air: readonly Air[];
  readonly seen: SkySeen;
  readonly centre: Vector3;
  readonly page: PagePlan;
  readonly wide: number;
  readonly range: Range;
}
interface TraceRequest extends Piece { readonly indices: Float32Array }
interface RowsRequest extends Piece { readonly traces: readonly Traces[] }
export type Laid = SkyBand & { readonly flowKmH: ReturnType<typeof flow> };

function piece<T extends Piece, U extends object>(estimateMs: number, make: (core: Core, request: T) => Generator<void, U>) {
  async function* steps(request: T): AsyncGenerator<void, Answer<U>> {
    const loaded = await weatherCore.soon();
    if (!loaded.ok) return failed({ kind: 'not-loaded', face: 'clouds', why: loaded.error.message });
    const core = weatherCore.own(), { hours, spinRadS, gravityMS2 } = request.air[0]!;
    openGlobe(core, { hours, spinRadS, gravityMS2, globe: joinAir(request.air, 'steady') }, request.wide);
    yield;
    return succeeded(yield* make(core, request));
  }
  return {
    estimateMs, into: 'sky', afterGround: true as const, sliceMs: () => 8,
    key: ({ key, page, range }: T) => JSON.stringify([key, page.size, page.halfKm, range]),
    steps, run: (request: T) => atTheEnd(steps(request)),
  };
}

// source: hour 48 Mars-sized globe, a quarter of 1,888 squared, 0.3 s marking, 3.82 s tracing and 24.49 s laying for the whole.
export const skyPieces = {
  'sky-footprint': piece(75, function* (core, { seen, centre, page, range }: Piece) {
    return footprint(core, centre, broadly(seen.up), page, range);
  }),
  'sky-trace': piece(960, (core, { indices }: TraceRequest) => trace(core, indices)),
  'sky-rows': { move: (request: RowsRequest) => arraysOf(request.traces), ...piece(6120, function* (core, { seen, centre, page, range, traces }: RowsRequest) {
    useTraces(core, traces);
    const band = yield* layRange(core, centre, page, range);
    return { ...band, flowKmH: flow(core, broadly(seen.up)) };
  }) },
};
