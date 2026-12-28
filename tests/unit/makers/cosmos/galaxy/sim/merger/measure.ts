import { expect } from 'vitest';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { emissionSettings } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/assembly';
import { generateGalaxySplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { deformSplatRange, newMapSample, quatToMat3, type DeformationMap } from '../../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { collideDust } from '../../../../../../../src/makers/cosmos/galaxy/scene/tides/collision';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { RADIATIVE_SPLAT_3D_FLOATS, metaArchetype } from '../../../../../../../src/makers/cosmos/galaxy/types';

export const F = RADIATIVE_SPLAT_3D_FLOATS;
type Buf = { splats: Float32Array; count: number };

export const PRESETS = ['antennae_merger', 'merger_parallel_tails', 'merger_coalescing', 'merger_minor'] as const;
export const scenario = (id: string, mTime: number) => ({ ...structuredClone(findScenario(id).params), mTime });
export const antennae = (mTime: number) => scenario('antennae_merger', mTime);
export const emitScene = (id: string, mTime: number): Buf => {
  const g = generateProceduralSplats(scenario(id, mTime));
  return { splats: g.splats.slice(), count: g.count };
};
export const emit = (mTime: number): Buf => emitScene('antennae_merger', mTime);
export const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));
export const wordsOf = (b: Buf) => new Uint32Array(b.splats.buffer, b.splats.byteOffset, b.count * F);
export const f16 = (h: number): number => {
  const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 31, m = h & 1023;
  return e === 0 ? s * 2 ** -14 * m / 1024 : e === 31 ? NaN : s * 2 ** (e - 15) * (1 + m / 1024);
};
export const quantile = (a: number[], q: number): number => {
  const b = [...a].sort((x, y) => x - y);
  return b[Math.min(b.length - 1, Math.floor(q * b.length))]!;
};

export function axes(buf: Float32Array, i: number) {
  const o = i * F;
  const R = quatToMat3(buf[o + 8]!, buf[o + 9]!, buf[o + 10]!, buf[o + 11]!, new Float64Array(9));
  const s = [buf[o + 4]!, buf[o + 5]!, buf[o + 6]!];
  const k = [0, 1, 2].sort((a, b) => s[b]! - s[a]!);
  return { major: [R[k[0]!]!, R[3 + k[0]!]!, R[6 + k[0]!]!], s: k.map((j) => s[j]!) };
}
export const angleDeg = (a: number[], b: number[]): number => {
  const c = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) /
    (Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!));
  return (Math.acos(Math.min(1, c)) * 180) / Math.PI;
};

export function temporal(p: Buf, c: Buf, n: Buf) {
  const index = (b: Buf) => {
    const w = wordsOf(b);
    const m = new Map<number, number>();
    for (let i = 0; i < b.count; i++) m.set(w[i * F + 15]! * 8 + metaArchetype(w[i * F + 3]!), i);
    return m;
  };
  const P = index(p), C = index(c), N = index(n);
  const speed: number[] = [], acc: number[] = [], amp: number[] = [], turn: number[] = [];
  let missing = 0;
  for (const [id, i] of C) {
    const j = P.get(id), k = N.get(id);
    if (j === undefined || k === undefined) {
      missing++;
      continue;
    }
    let v2 = 0, a2 = 0;
    for (let d = 0; d < 3; d++) {
      v2 += ((n.splats[k * F + d]! - p.splats[j * F + d]!) / 2) ** 2;
      a2 += (n.splats[k * F + d]! - 2 * c.splats[i * F + d]! + p.splats[j * F + d]!) ** 2;
    }
    speed.push(Math.sqrt(v2));
    acc.push(Math.sqrt(a2));
    const light = (x: number) => x > 20 ? Math.log(x) : Math.log(Math.log1p(Math.exp(x)));
    if (Math.max(n.splats[k * F + 12]!, c.splats[i * F + 12]!) > -12) amp.push(Math.abs(light(n.splats[k * F + 12]!) - light(c.splats[i * F + 12]!)));
    const A = axes(c.splats, i), B = axes(n.splats, k);
    if (A.s[0]! > 1.5 * A.s[1]!) turn.push(angleDeg(A.major, B.major));
  }
  return { missing, speed99: quantile(speed, 0.99), acc99: quantile(acc, 0.99), amp99: quantile(amp, 0.99), turn99: quantile(turn, 0.99) };
}

export function flowStretch(map: DeformationMap, px: number, py: number) {
  const a = newMapSample(), b = newMapSample();
  const h = 0.01;
  const cols: number[][] = [];
  for (const [dx, dy] of [[h, 0], [0, h]] as const) {
    map.map(px + dx, py + dy, 0, false, a, true);
    map.map(px - dx, py - dy, 0, false, b, true);
    cols.push([0, 1, 2].map((k) => (a.x[k]! - b.x[k]!) / (2 * h)));
  }
  const [u, v] = cols as [number[], number[]];
  const g11 = u[0]! ** 2 + u[1]! ** 2 + u[2]! ** 2;
  const g12 = u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const g22 = v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2;
  const hh = Math.hypot((g11 - g22) / 2, g12);
  const l1 = (g11 + g22) / 2 + hh, l2 = Math.max((g11 + g22) / 2 - hh, 1e-12);
  const e = Math.abs(g12) > 1e-12 ? [g12, l1 - g11] : g11 >= g22 ? [1, 0] : [0, 1];
  return { dir: [0, 1, 2].map((k) => e[0]! * u[k]! + e[1]! * v[k]!), shear: 0.5 * Math.log(l1 / l2) };
}

export function expectCoherence(r: ReturnType<typeof temporal>) {
  expect(r.missing).toBe(0);
  expect(r.speed99).toBeLessThan(0.15);
  expect(r.acc99).toBeLessThan(0.1);
  expect(r.amp99).toBeLessThan(0.02);
  expect(r.turn99).toBeLessThan(25);
}

export function placed(mTime: number, id = 'antennae_merger') {
  const params = scenario(id, mTime);
  const scene = buildGalaxyScene(params);
  const parts = scene.galaxies.map(({ spec, map }) => {
    const canon = generateGalaxySplats(spec.params, undefined, emissionSettings(params, scene, spec.params));
    const out = canon.splats.slice();
    const flowDisturbance = new Float32Array(canon.count);
    deformSplatRange(out, new Uint32Array(out.buffer), 0, canon.count, map!, flowDisturbance);
    return { map: map!, canon: { splats: canon.splats, count: canon.count }, out: { splats: out, count: canon.count, flowDisturbance } };
  });
  collideDust(parts.map((p) => p.out));
  return parts;
}
