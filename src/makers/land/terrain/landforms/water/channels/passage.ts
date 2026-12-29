import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../../../../core/math/vec';
import { decay, rind } from '../../../history/laws';
import { LIQUID } from '../../../history/world';
import { STONES } from '../../../history/stone';
import type { PlaceMatterRecord } from '../../../../minerals/place';
import type { WaterReading } from '../../../../waters/face';
import type { ClimateSample } from '../../../../climate/sample';

// source: local-ground/niches/src/lands.rs Cave::ceiling, 24 m reach and 4.2 m opening
export const PASSAGE_REACH_M = 24;
export const OPENING_M = 4.2;

interface Dissolution {
  readonly kind: 'groundwater dissolution';
  readonly liquid: 'water' | 'brine';
  readonly carbonateShare: number;
  readonly runoffMYr: number;
  readonly crustAgeGyr: number;
  readonly waterTableM: number;
  readonly warmthK: number;
  readonly tangentSpeedMS: number;
}

export interface Passage {
  readonly kind: 'cave' | 'arch';
  readonly a: Vector3;
  readonly b: Vector3;
  readonly radiusM: number;
  readonly cause?: Dissolution;
}

export interface PlacedPassage extends Passage { readonly seed: number }

export function boreOf(p: Passage) {
  return { form: 'cone' as const, what: p.kind, a: p.a, b: p.b, ra: p.radiusM, rb: p.radiusM };
}

export function passageAt(up: Vector3, radiusM: number, water: WaterReading, rock: PlaceMatterRecord, air: ClimateSample,
  heightM: (d: Vector3) => number): Passage | undefined {
  if (water.bodyKind !== 'ground-water' || !water.present || water.surfacePresent) return;
  const { liquid, warmthK, waterTableM } = water, runoffMYr = air.annualRunoffMYr;
  if (liquid !== 'water' && liquid !== 'brine') return;
  const carbonateShare = (rock.minerals.calcite ?? 0) + (rock.minerals.dolomite ?? 0);
  if (!(carbonateShare > 0 && runoffMYr > 0)) return;
  const flow = water.flowVectorBodyMS, along = sub(flow, scale(up, dot(up, flow)));
  const tangentSpeedMS = len(along);
  if (!(tangentSpeedMS > 0)) return;
  const { crustAgeGyr } = rock.formation;
  const rate = decay(warmthK, runoffMYr, LIQUID[liquid]);
  const boreM = Math.min(OPENING_M / 2, rind(rate, crustAgeGyr * 1e9, carbonateShare * STONES.limestone.soluble));
  if (!(boreM > 0 && heightM(up) > waterTableM + 2 * boreM)) return;
  const centre = scale(up, radiusM + waterTableM + boreM);
  const axis = unit(along);
  const stations = Math.ceil(PASSAGE_REACH_M / (OPENING_M / 2));
  function mouth(sign: number) {
    for (let i = 1; i <= stations; i++) {
      const pointM = add(centre, axis, sign * PASSAGE_REACH_M * i / stations);
      if (len(pointM) - radiusM - heightM(unit(pointM)) >= boreM) return pointM;
    }
  }
  const downstream = mouth(1), upstream = mouth(-1);
  const a = downstream ?? upstream;
  if (!a) return;
  const kind = downstream && upstream ? 'arch' : 'cave';
  const b = downstream ? upstream ?? add(centre, axis, -PASSAGE_REACH_M) : add(centre, axis, PASSAGE_REACH_M);
  const cause: Dissolution = { kind: 'groundwater dissolution', liquid, carbonateShare, runoffMYr, crustAgeGyr,
    waterTableM, warmthK, tangentSpeedMS };
  return { kind, a, b, radiusM: boreM, cause };
}
