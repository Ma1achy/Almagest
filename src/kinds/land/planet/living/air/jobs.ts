import { direction, faceOf, levelForCellM, texelM } from '../../../../../core/math/geometry/cube';
import { len, type Vector3 } from '../../../../../core/math/vec';
import { failed, succeeded } from '../../../../../core/result';
import { airExtentKm } from '../../../../../engine/render/volume/air/record';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import type { Answer, Spot, Take, UniverseAsked } from '../../../../../universe/address/faces';
import { read } from '../../../../../universe/time/clock';

export interface AirRequest extends UniverseAsked {
  readonly address: string;
  readonly ticks: string;
  readonly revision: number;
  readonly spot: Spot;
}

export interface SolvedAir {
  readonly data: Float32Array;
  readonly radiusM: number;
  readonly outerKm: number;
}

export function airSpot(eyeM: Vector3, radiusM: number, focalPx: number): Spot {
  const heightM = Math.max(0, len(eyeM) - radiusM);
  // source: planet-air volume's 250 m near-ground weather cells, coarsened to the pixel footprint.
  const level = levelForCellM(radiusM, Math.max(250, heightM / focalPx));
  const cellM = texelM(radiusM, level);
  const { face, u, v } = faceOf(eyeM);
  const snap = (x: number) => Math.round(x * radiusM / cellM) * cellM / radiusM;
  return { direction: direction(face, snap(u), snap(v)), cellM };
}

export async function makeAir(request: AirRequest, take: Take): Promise<Answer<SolvedAir | undefined>> {
  const moment = read(request.ticks);
  if (!moment.ok) return failed({ kind: 'outside-law', law: 'air clock', says: moment.error.message });
  const field = await atPlace(take, 'air', { address: request.address, moment: moment.value });
  if (!field.ok) return field;
  const column = field.value.at(request.spot);
  if (!column.ok) return column;
  if (column.value.topM === 0) return succeeded(undefined);
  const view = column.value.open();
  if (!view.ok) return view;
  if (!view.value.pack) return failed({ kind: 'part-not-in-yet', what: 'Solved air tables at ' + request.address });
  const packed = view.value.pack();
  if (!packed.ok) return packed;
  return succeeded({ data: packed.value, radiusM: column.value.radiusM, outerKm: airExtentKm(packed.value) });
}

// source: air-wgsl.test.ts clear sky solve, 14 to 18 seconds with the shared CPU.
export const airJobs = { id: 'planet-air', jobs: { solve: { estimateMs: 15000, opens: 0, keep: 'air-solve-1' } } };

export function openAirJobs(takeFor: (universe: UniverseAsked) => Take) {
  return { id: airJobs.id, jobs: { solve: {
    ...airJobs.jobs.solve,
    run: (request: AirRequest) => makeAir(request, takeFor({ seed: request.seed, how: request.how })),
  } } };
}
