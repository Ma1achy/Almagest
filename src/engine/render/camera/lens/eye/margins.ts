import { clamp } from '../../../../../core/math/vec';
import type { Millimetres } from '../../../../../core/units';
import type { EyeState, LidRecord, Pair } from './record';

export const between = (from: number, to: number, share: number) => from + (to - from) * share;
export const MARGIN_SAMPLES = 33;

// source: Gullstrand schematic eye: cornea radius 7.8 mm, globe radius 12 mm with its centre 13.5 mm behind the apex, entrance pupil 3.05 mm behind the apex.
const CORNEA_MM = 7.8;
const GLOBE_MM = 12;
const APEX_MM = 3.05;
export const GLOBE_CENTRE_MM = APEX_MM - 13.5;

export interface MarginPoint {
  readonly inner: readonly [number, number, number];
  readonly outward: readonly [number, number, number];
}

function eyeFrontMm(offAxisMm: number): Millimetres {
  const cornea = offAxisMm < CORNEA_MM ? APEX_MM - CORNEA_MM + Math.sqrt(CORNEA_MM ** 2 - offAxisMm ** 2) : -Infinity;
  const globe = GLOBE_CENTRE_MM + Math.sqrt(Math.max(1, GLOBE_MM ** 2 - offAxisMm ** 2));
  return Math.max(cornea, globe);
}

export interface LidCurve {
  readonly heightMm: Millimetres;
  readonly peakMm: Millimetres;
  readonly bendPerMm: number;
  readonly tilt: number;
}

export function lidCurve(lids: readonly LidRecord[], index: number, state: EyeState): LidCurve {
  const lid = lids[index]!, shut = clamp(state.shut, 0, 1), { blink } = lid;
  const awake = between(lid.openMm, lid.squintMm, clamp(state.squint, 0, 1));
  const lag = GLOBE_MM * Math.sin((state.gazeUpDeg * Math.PI) / 180) * (1 - lid.followsGaze);
  const onto = 'atMm' in lid.shuts ? lid.shuts.atMm - lid.openMm + awake : -lidCurve(lids, lid.shuts.onLid, state).heightMm;
  return {
    heightMm: between(awake - lag * Math.sin((lid.comesFromDeg * Math.PI) / 180), onto, shut),
    peakMm: lid.peakMm + blink.slidesMm * shut, bendPerMm: lid.bendPerMm / (1 + blink.flattens * shut), tilt: 4 * shut * (1 - shut) * blink.tilt,
  };
}

export function marginAt(curve: LidCurve, alongMm: Millimetres): MarginPoint {
  const v = curve.heightMm - curve.bendPerMm * (alongMm - curve.peakMm) ** 2 - curve.tilt * alongMm;
  const z = eyeFrontMm(Math.hypot(alongMm, v));
  const length = Math.hypot(alongMm, v, z - GLOBE_CENTRE_MM);
  return { inner: [alongMm, v, z], outward: [alongMm / length, v / length, (z - GLOBE_CENTRE_MM) / length] };
}

export function toView(lid: LidRecord, along: number, up: number): Pair {
  const from = (lid.comesFromDeg * Math.PI) / 180;
  const c = Math.cos(from), s = Math.sin(from);
  return [along * s + up * c, up * s - along * c];
}

export function marginTable(lids: readonly LidRecord[], index: number, state: EyeState): Float32Array {
  const lid = lids[index]!, curve = lidCurve(lids, index, state);
  const table = new Float32Array(MARGIN_SAMPLES * 4);
  for (let i = 0; i < MARGIN_SAMPLES; i++) {
    const along = between(lid.cornersMm[0], lid.cornersMm[1], i / (MARGIN_SAMPLES - 1));
    const { inner, outward } = marginAt(curve, along);
    table.set([inner[1], inner[2], inner[1] + lid.thicknessMm * outward[1], inner[2] + lid.thicknessMm * outward[2]], i * 4);
  }
  return table;
}
