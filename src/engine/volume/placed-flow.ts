import type { V3 } from './residency';
import type { FlowSpectrum } from '../../makers/galaxy/physics/gas/flow-spectra';
import type { FlowSpec } from '../../makers/galaxy/flow-spec';
import { randF32 } from '../../core/rng';
import { STREAM_PHOTO_VARIATION } from '../../core/streams';

export const FLOW_FAR = 40, FLOW_NEAR = 60;
export interface FlowHead {
  name: string;

  dims: V3;
  levels: number;
  decades: number;
  filled: number[];

  share: V3;

  dust: number;

  star: V3;

  cellPc: number;

  spectrum: FlowSpectrum;

  lines: V3;

  points: number[][];

  source?: { lumLsun: number; logAge: number; logZ: number };
}
const unit = (v: readonly number[]) => { const n = Math.hypot(...v) || 1; return v.map(x => x / n) as V3; };
const cross = (a: readonly number[], b: readonly number[]) =>
  [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!] as V3;
export interface PlacedFlow {

  rows: [V3, V3, V3];

  cell: number;

  lum: number;
  centre: V3;
  dust: number;
  star: number;
}
export function placeFlow(s: FlowSpec, head: FlowHead, kpcPerUnit: number): PlacedFlow {
  const u = (k: number) => randF32(s.seed, STREAM_PHOTO_VARIATION, 0x464c, k);
  const mu = 2 * u(0) - 1, ph = 2 * Math.PI * u(1), sin = Math.sqrt(1 - mu * mu);
  const x = unit(s.axis ?? [sin * Math.cos(ph), sin * Math.sin(ph), mu]);
  const e = unit(cross(Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x)), f = cross(x, e);
  const roll = 2 * Math.PI * u(2), c = Math.cos(roll), q = Math.sin(roll), flip = u(3) < 0.5 ? -1 : 1;
  const y = [0, 1, 2].map(i => c * e[i]! + q * f[i]!) as V3;
  const z = [0, 1, 2].map(i => flip * (c * f[i]! - q * e[i]!)) as V3;

  const lengthPc = s.lengthPc ?? 0.15 * 8 ** u(4);
  return { rows: [x, y, z], cell: lengthPc / head.dims[0] / (1000 * kpcPerUnit), centre: [...s.centre],
    lum: 1e-6 * (s.lumLsun ?? 10 ** (-2.5 + 1.5 * u(5))), dust: s.dust ?? 0, star: s.star ?? 1 };
}
export function flowPoint(p: PlacedFlow, star: readonly number[], q: readonly number[]): V3 {
  const d = q.map((x, i) => (x - star[i]!) * p.cell);
  return [0, 1, 2].map(i => p.centre[i]! + p.rows[0][i]! * d[0]! + p.rows[1][i]! * d[1]! + p.rows[2][i]! * d[2]!) as V3;
}
export function flowWeight(p: PlacedFlow, dims: V3, eye: readonly number[], focalPx: number): { px: number; weight: number } {
  const length = dims[0] * p.cell, range = Math.hypot(...eye.map((x, i) => x - p.centre[i]!));
  const px = length * focalPx / Math.max(range, 1e-3 * length);
  const t = Math.min(1, Math.max(0, (px - FLOW_FAR) / (FLOW_NEAR - FLOW_FAR)));
  return { px, weight: t * t * (3 - 2 * t) };
}
export function seededJets(anchors: readonly { x: number; y: number; z: number; radius: number; kind: number; logAge: number }[], seed: number, count: number): FlowSpec[] {
  const young = anchors.filter(a => a.kind > 0 && a.logAge < 6.8);
  return Array.from({ length: young.length ? count : 0 }, (_, i) => {
    const u = (k: number) => randF32(seed, STREAM_PHOTO_VARIATION, 0x4a00 + i, k);
    const a = young[Math.min(young.length - 1, Math.floor(u(0) * young.length))]!;
    const r = a.radius * Math.cbrt(u(1)), mu = 2 * u(2) - 1, ph = 2 * Math.PI * u(3), s = Math.sqrt(1 - mu * mu);
    return { piece: 'young-star', seed: (Math.imul(seed, 0x9e3779b1) + i) >>> 0,
      centre: [a.x + r * s * Math.cos(ph), a.y + r * s * Math.sin(ph), a.z + 0.3 * r * mu] };
  });
}
