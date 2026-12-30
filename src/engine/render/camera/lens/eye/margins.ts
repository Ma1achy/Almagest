import { clamp } from '../../../../../core/math/vec';
import type { Millimetres } from '../../../../../core/units';
import type { EyeState, LidRecord, Pair } from './record';

export const between = (from: number, to: number, share: number) => from + (to - from) * share;
export const MARGIN_SAMPLES = 33;

// source: Gullstrand schematic eye: cornea radius 7.8 mm, globe radius 12 mm with its centre 13.5 mm behind the apex, entrance pupil 3.05 mm behind the apex.
export const CORNEA_MM = 7.8;
export const GLOBE_MM = 12;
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

export function lidHeightMm(lid: LidRecord, state: EyeState): Millimetres {
  const awake = between(lid.openMm, lid.squintMm, clamp(state.squint, 0, 1));
  const lag = GLOBE_MM * Math.sin((state.gazeUpDeg * Math.PI) / 180) * (1 - lid.followsGaze);
  return between(awake - lag * Math.sin((lid.comesFromDeg * Math.PI) / 180), lid.shutMm, clamp(state.shut, 0, 1));
}

export function marginAt(lid: LidRecord, heightMm: Millimetres, alongMm: Millimetres): MarginPoint {
  const [near, far] = lid.cornersMm;
  const across = clamp((alongMm - near) / (far - near), 0, 1);
  const corner = between(lid.cornerHeightsMm[0], lid.cornerHeightsMm[1], across);
  const atPeak = between(lid.cornerHeightsMm[0], lid.cornerHeightsMm[1], (lid.peakMm - near) / (far - near));
  const side = alongMm < lid.peakMm ? (alongMm - lid.peakMm) / (near - lid.peakMm) : (alongMm - lid.peakMm) / (far - lid.peakMm);
  const v = corner + (heightMm - atPeak) * (1 - clamp(side, 0, 1) ** lid.bend);
  const z = eyeFrontMm(Math.hypot(alongMm, v));
  const length = Math.hypot(alongMm, v, z - GLOBE_CENTRE_MM);
  return { inner: [alongMm, v, z], outward: [alongMm / length, v / length, (z - GLOBE_CENTRE_MM) / length] };
}

export function toView(lid: LidRecord, along: number, up: number): Pair {
  const from = (lid.comesFromDeg * Math.PI) / 180;
  const c = Math.cos(from), s = Math.sin(from);
  return [along * s + up * c, up * s - along * c];
}

export function marginTable(lid: LidRecord, state: EyeState): Float32Array {
  const heightMm = lidHeightMm(lid, state);
  const table = new Float32Array(MARGIN_SAMPLES * 4);
  for (let i = 0; i < MARGIN_SAMPLES; i++) {
    const along = between(lid.cornersMm[0], lid.cornersMm[1], i / (MARGIN_SAMPLES - 1));
    const { inner, outward } = marginAt(lid, heightMm, along);
    table.set([inner[1], inner[2], inner[1] + lid.thicknessMm * outward[1], inner[2] + lid.thicknessMm * outward[2]], i * 4);
  }
  return table;
}
