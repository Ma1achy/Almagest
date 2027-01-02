import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../../../../core/math/vec';
import { conduit, streamIn, type Cause, type Stream } from './conduit';
import type { StoneName } from '../../../history/stone';
import type { ReliefPart } from '../../erosion/profiles';
import type { PlaceMatterRecord } from '../../../../minerals/place';
import type { WaterReading } from '../../../../waters/face';
import type { ClimateSample } from '../../../../climate/sample';

// source: local-ground/niches/src/lands.rs Cave::ceiling, 24 m reach and 4.2 m opening
export const PASSAGE_REACH_M = 24;
export const OPENING_M = 4.2;
const MOUTH_HALVINGS = 10;

export interface Passage {
  readonly kind: 'cave' | 'arch';
  readonly a: Vector3;
  readonly b: Vector3;
  readonly radiusM: number;
  readonly cause: Cause;
  readonly lining: StoneName;
  readonly form: 'cave' | 'ice cave' | 'lava tube';
  readonly stream?: Stream;
}

export interface PlacedPassage extends Passage { readonly seed: number }

export function boreOf(p: Passage) {
  return { form: 'cone' as const, what: p.kind, a: p.a, b: p.b, ra: p.radiusM, rb: p.radiusM };
}

export function passageAt(up: Vector3, radiusM: number, water: WaterReading, rock: PlaceMatterRecord, air: ClimateSample,
  heightM: (d: Vector3) => number): Passage | undefined {
  if (water.bodyKind !== 'ground-water' || !water.present || water.surfacePresent) return;
  const flow = water.flowVectorBodyMS, along = sub(flow, scale(up, dot(up, flow)));
  const channel = conduit(water, rock, air, len(along), OPENING_M / 2);
  if (!channel) return;
  const { boreM, cause, lining, form } = channel;
  const stream = streamIn(cause, along, boreM, water.aquiferDepthM, 2 * PASSAGE_REACH_M);
  const floorM = cause.waterTableM - (stream?.depthM ?? 0);
  return excavate(up, radiusM, unit(along), floorM, boreM, heightM, { cause, lining, stream, form });
}

export function drainedFlow(up: Vector3, radiusM: number, flow: ReliefPart, heightM: (d: Vector3) => number): Passage | undefined {
  const thicknessM = flow.reliefM;
  // source: estimated central conduit, equal thickness for the cooled roof and floor, each one bore radius.
  const boreM = Math.min(OPENING_M / 2, thicknessM / 4);
  const floorM = heightM(up) - 3 * boreM;
  const cause: Cause = { kind: 'drained lava', crustAgeGyr: flow.ageGyr, thicknessM };
  return excavate(up, radiusM, flow.along, floorM, boreM, heightM, { cause, lining: 'basalt', form: 'lava tube' });
}

function excavate(up: Vector3, radiusM: number, axis: Vector3, floorM: number, boreM: number,
  heightM: (d: Vector3) => number, record: Pick<Passage, 'cause' | 'lining' | 'stream' | 'form'>): Passage | undefined {
  if (!(boreM > 0 && heightM(up) > floorM + 2 * boreM)) return;
  const centre = scale(up, radiusM + floorM + boreM);
  const stations = Math.ceil(PASSAGE_REACH_M / (OPENING_M / 2));
  const centreAt = (alongM: number) => add(centre, axis, alongM), opens = (pointM: Vector3) => len(pointM) - radiusM - heightM(unit(pointM)) >= boreM;
  // source: OURS, a mouth stands where the floor comes out of the ground, to some millimetres, or one could not step in
  function mouth(sign: number) {
    for (let i = 1; i <= stations; i++) {
      let out = sign * PASSAGE_REACH_M * i / stations, covered = sign * PASSAGE_REACH_M * (i - 1) / stations;
      if (!opens(centreAt(out))) continue;
      for (let n = 0; n < MOUTH_HALVINGS; n++) { const middle = (out + covered) / 2; if (opens(centreAt(middle))) out = middle; else covered = middle; }
      return centreAt(out);
    }
  }
  const downstream = mouth(1), upstream = mouth(-1);
  const a = downstream ?? upstream;
  if (!a) return;
  const kind = downstream && upstream ? 'arch' : 'cave';
  const b = downstream ? upstream ?? add(centre, axis, -PASSAGE_REACH_M) : add(centre, axis, PASSAGE_REACH_M);
  return { kind, a, b, radiusM: boreM, ...record };
}
