// source: Planck (0.02-0.04 A_V toward poles)
// Data and sources: makers/galaxy/physics/data/gas/local-ism.json; the Sun from milky-way.ts.
import { params as gas } from '../physics/data/params';
import mixture from '../physics/data/gas/cloud-mixture.json';
import localIsm from '../physics/data/gas/local-ism.json';
import nearby from '../physics/data/gas/near-clouds.json';
import beyond from '../physics/data/gas/far-clouds.json';
import { MILKY_WAY, galacticDirection } from '../catalogue/milky-way';

export function sunScene(kpcPerUnit: number): [number, number, number] {
  return [MILKY_WAY.r0Kpc / kpcPerUnit, 0, MILKY_WAY.zSunKpc / kpcPerUnit];
}

/** Local Bubble: centre, in-plane and vertical semi-axes (scene units) and interior density floor. */
export function localCavity(kpcPerUnit: number, strength: number, bubble = 0): Float32Array {
  const s = sunScene(kpcPerUnit);
  if (bubble > 0) {
    const unit = bubble / (1000 * kpcPerUnit);
    return Float32Array.of(...s, unit * gas.bubbleRadius, unit * gas.bubbleNorth, 0,
      unit * gas.bubbleSouth, gas.bubbleShell / gas.bubbleRadius);
  }
  const c = localIsm.cavity;
  return Float32Array.of(s[0], s[1], s[2], c.radiusPc / 1000 / kpcPerUnit,
    c.heightPc / 1000 / kpcPerUnit, 1 - strength * (1 - c.floor), 0, 0);
}

export interface LocalCloud {
  pos: [number, number, number];
  scale: [number, number, number];
  quat: [number, number, number, number];
  tauV0: number;
}

type Vec = [number, number, number];
export interface Complex {
  name: string;
  parts?: { share: number; offset: Vec; axes: Complex['axes']; sigma: Vec }[];
  centre: Vec;
  axes: [number[], number[], number[]];
  sigma: Vec;
  mass: number;
}

// source: Planck
export function localParents(kpcPerUnit: number): Complex[] {
  const sun = sunScene(kpcPerUnit);
  const fwhm = 1 / (2 * Math.sqrt(2 * Math.log(2)));
  return localIsm.clouds.map((c) => {
    const f = galacticDirection(c.l, c.b);
    const east = [Math.sin(c.l * Math.PI / 180), Math.cos(c.l * Math.PI / 180), 0];
    const north = [east[1]! * f[2] - east[2]! * f[1], east[2]! * f[0] - east[0]! * f[2], east[0]! * f[1] - east[1]! * f[0]];
    const pa = c.paDeg * Math.PI / 180;
    const major = north.map((n, i) => Math.cos(pa) * n + Math.sin(pa) * east[i]!);
    const minor = north.map((n, i) => -Math.sin(pa) * n + Math.cos(pa) * east[i]!);
    const d = c.dPc / 1000 / kpcPerUnit;
    const width = (deg: number) => d * Math.tan(deg * Math.PI / 180) * fwhm;
    const sMin = width(c.minDeg);
    const sMaj = width(c.majDeg);
    return {
      name: c.name,
      centre: [sun[0] + d * f[0], sun[1] + d * f[1], sun[2] + d * f[2]],
      axes: [major, minor, [...f]], sigma: [sMaj, sMin, sMin],
      mass: 2 * Math.PI * sMaj * sMin * c.av / 1.086,
    };
  });
}

// source: near-clouds.json, far-clouds.json (tools/milky-way/)
export function nearClouds(kpcPerUnit: number): Complex[] {
  const sun = sunScene(kpcPerUnit), unit = 1 / (1000 * kpcPerUnit);
  const basis = [galacticDirection(0, 0), galacticDirection(90, 0), galacticDirection(0, 90)];
  const turn = (v: number[]) => [0, 1, 2].map(i => basis.reduce((s, e, a) => s + v[a]! * e[i]!, 0)) as Vec;
  return [...nearby.parts, ...beyond.parts].map(q => {
    const major = turn(q.slice(7, 10)), rough = turn(q.slice(10, 13));
    const along = rough.reduce((s, x, i) => s + x * major[i]!, 0), long = Math.hypot(...major);
    const second = rough.map((x, i) => x - along * major[i]! / long ** 2), size = Math.hypot(...second);
    const a = major.map(x => x / long), b = second.map(x => x / size);
    return { name: 'near', centre: turn(q.slice(1, 4)).map((x, i) => sun[i]! + unit * x) as Vec,
      axes: [a, b, [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]],
      sigma: q.slice(4, 7).map(x => x * unit) as Vec, mass: q[0]! * unit ** 2 };
  });
}
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
/**
 * Weight of the measured clouds at a place of the plane (kpc, the galaxy's frame): the model's own gas is left out by as
 * much. Toward l = 0 to 240 they go on to 1 kpc and fade out by 1.25; elsewhere from .32 to .43. Twin: gas-maps.wgsl measured_share.
 */
export function measuredShare(xKpc: number, yKpc: number) {
  const dx = MILKY_WAY.r0Kpc - xKpc, d = 1000 * Math.hypot(dx, yKpc), l = (Math.atan2(yKpc, dx) * 180 / Math.PI + 360) % 360;
  const out = ([a, b]: readonly number[]) => smooth((b! - d) / (b! - a!)), [first, last] = beyond.sectorDeg as [number, number];
  return Math.max(out(nearby.fadePc), out(beyond.fadePc) * smooth((l - first) / 10) * smooth((last - l) / 10));
}
export const NEAR_WARM = nearby.warmKept;

// source: Edenhofer 2024 via tools/milky-way/complexes.py
export function cloudComponents(c: Complex): Complex[] {
  if (c.parts) return c.parts.map(p => ({ name: c.name, centre: c.centre.map((x, i) => x + p.offset[i]!) as Vec, axes: p.axes, sigma: p.sigma, mass: c.mass * p.share }));
  const rows = (mixture as Record<string, number[][]>)[c.name];
  if (!rows) return [c];
  const total = rows.reduce((s, a) => s + a[0]!, 0);
  return rows.map(a => {
    const centre = c.centre.map((x, i) =>
      c.axes.reduce((v, axis, j) => v + axis[i]! * c.sigma[j]! * a[1 + j]!, x)) as Vec;
    const sigma = c.sigma.map((s, i) => s * a[4 + i]!) as Vec;
    const j = sigma.indexOf(Math.max(...sigma));
    const rotate = <T>(v: [T, T, T]): [T, T, T] => [v[j]!, v[(j+1)%3]!, v[(j+2)%3]!];
    return { name: c.name, centre, axes: rotate(c.axes), sigma: rotate(sigma), mass: c.mass * a[0]! / total };
  });
}

export const complexShapes = (parts: number) => localIsm.clouds.map(c => ({ rows: (mixture as Record<string, number[][]>)[c.name] ?? [], aspect: c.majDeg / c.minDeg }))
  .filter(c => c.rows.length === parts);

export function localClouds(kpcPerUnit: number, strength: number): LocalCloud[] {
  if (!(strength > 0)) return [];
  return localParents(kpcPerUnit).flatMap(cloudComponents).map(c => ({
    pos: c.centre, scale: c.sigma, quat: quatFromAxes(...c.axes),
    tauV0: strength * c.mass * Math.min(...c.sigma) / (2 * Math.PI * c.sigma[0] * c.sigma[1] * c.sigma[2]),
  }));
}

function quatFromAxes(a: number[], b: number[], c: number[]): [number, number, number, number] {
  const [m00, m10, m20] = a as [number, number, number];
  const [m01, m11, m21] = b as [number, number, number];
  const [m02, m12, m22] = c as [number, number, number];
  const tr = m00 + m11 + m22;
  let q: [number, number, number, number];
  if (tr > 0) {
    const k = 2 * Math.sqrt(1 + tr);
    q = [(m21 - m12) / k, (m02 - m20) / k, (m10 - m01) / k, k / 4];
  } else if (m00 > m11 && m00 > m22) {
    const k = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [k / 4, (m01 + m10) / k, (m02 + m20) / k, (m21 - m12) / k];
  } else if (m11 > m22) {
    const k = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / k, k / 4, (m12 + m21) / k, (m02 - m20) / k];
  } else {
    const k = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / k, (m12 + m21) / k, k / 4, (m10 - m01) / k];
  }
  return q;
}
