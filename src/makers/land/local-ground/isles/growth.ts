import type { Mist } from '../../../../core/physics/matter/mist';
import { hangerOf } from '../../../life/flora/herbs/hang';
import { HOLM_TREES } from '../../../life/flora/trees/invent';
import { wood, type Stem } from '../../../life/flora/sites/wood';
import { Rand, TAU, type Vector3, clamp, mix, noise, sat, unit } from '../../../life/flora/kit';
import { body, frameOf, site, supply, type Isle, type World } from './index';

export interface Rooted { at: Vector3; stem: Stem }

const KINDS = Object.keys(HOLM_TREES).filter(k => k !== 'holm-giant');
const made = new Map<string, readonly Rooted[]>();

export function treesOn(w: World, i: Isle): readonly Rooted[] {
  const key = JSON.stringify([w, i]);
  const had = made.get(key);
  if (had) return had;
  const B = body(i);
  const G = site(w, i, B);
  const to = frameOf(i).to;
  const e = 1.4 * i.R;
  const out: Rooted[] = [];
  for (const s of wood(G, -e, -e, e, e, { trees: KINDS })) {
    if (G.edge(s.x, s.y) > 0.985) continue;
    const z = G.real(s.x, s.y);
    if (z < s.z - 3) continue;
    s.z = z;
    out.push({ at: to([s.x, s.y, z - 0.05]), stem: s });
  }
  if (made.size > 40) made.clear();
  made.set(key, out);
  return out;
}

// source: makers/life/alien/island-ecology/isle.ts (springs)
export function fallsOf(w: World, i: Isle, wind: readonly [number, number], storm = 0.35): Mist[] {
  const B = body(i);
  const fr = frameOf(i);
  const res: Mist[] = [];
  const wat = supply(w, i);
  const n = i.R > 200 ? 5 : i.R > 60 ? 3 : i.R > 22 ? 1 : 0;
  const used: number[] = [];
  const low = Array.from({ length: 64 }, (_, k) => {
    const g = TAU * k / 64;
    const r = B.rim(g) * 0.9;
    return { g, z: B.top(r * Math.cos(g), r * Math.sin(g)) + (fr.m[8]! * Math.cos(g) + fr.m[9]! * Math.sin(g)) * r };
  }).sort((x, y) => x.z - y.z);
  for (const o of low) {
    if (used.length >= n) break;
    if (used.some(u => Math.abs(Math.atan2(Math.sin(u - o.g), Math.cos(u - o.g))) < 0.55)) continue;
    used.push(o.g);
    const c = Math.cos(o.g);
    const q = Math.sin(o.g);
    const z0 = B.top(B.rim(o.g) * 0.95 * c, B.rim(o.g) * 0.95 * q) - 1.2;
    let r = B.rim(o.g) * 1.25;
    for (let u = 0; u < 90 && B.f(r * c, r * q, z0) <= 0; u++) r -= i.R * 0.006;
    const at = fr.to([(r + 0.6) * c, (r + 0.6) * q, z0 + 0.6]);
    const Q = (wat.rain + wat.comb + storm * wat.storm) / n;
    const half = clamp(1.6 * Q ** 0.5, 0.5, 9);
    if (Q < 0.004) continue;
    res.push({
      is: 'fall',
      at,
      out: unit([fr.m[0]! * c + fr.m[1]! * q, fr.m[4]! * c + fr.m[5]! * q, 0]),
      half,
      high: Math.min(at[2] - 5, i.T * 0.8 + 700),
      flow: Q / (2 * half),
      speed: 1.2 + 0.8 * Q ** 0.3,
      pull: w.g,
      wind,
      seed: (i.seed % 97) + used.length * 5,
    });
  }
  return res;
}

export function puffsOf(i: Isle, seed: number, wind: readonly [number, number], share = 1): Mist[] {
  if (i.R < 45) return [];
  const R = new Rand(i.seed * 7 + seed);
  const n = Math.round((3 + i.R / 60) * share);
  return Array.from({ length: n }, (): Mist => {
    const a = Math.atan2(-wind[1], -wind[0]) + (R.u() + R.u() - 1) * 2.6;
    const r = i.R * mix(0.75, 1.5, R.u());
    const z = i.c[2] - i.T * mix(0.02, 0.6, R.u());
    const s = i.R * mix(0.22, 0.55, R.u() ** 1.4);
    const at: Vector3 = [i.c[0] + r * Math.cos(a), i.c[1] + r * Math.sin(a), z];
    const half: Vector3 = [s * mix(1.2, 2.2, R.u()), s * mix(1.2, 2.2, R.u()), s * mix(0.6, 0.95, R.u())];
    const loss = 0.016 * mix(0.35, 1.3, R.u()) * Math.min(3, 150 / s);
    return { is: 'puff', at, half, loss, lumps: s * 0.62, seed: R.u() * 50 };
  });
}

// source: makers/life/flora/herbs/hang.ts
export interface Strand {
  plant: string;
  at: Vector3;
  turn: number;
  size: number;
  form: number;
  own: number;
}

export function strandsOf(i: Isle): Strand[] {
  const B = body(i);
  const fr = frameOf(i);
  const R = new Rand(i.seed + 5);
  const out: Strand[] = [];
  const n = Math.round(TAU * i.R * 1.1);
  const put = (leafy: boolean, L: number, r: number, c: number, q: number, z: number, size: number) => {
    const w = fr.to([(r - 0.2) * c, (r - 0.2) * q, z + 0.3]);
    const v = Math.floor(R.u() * 64);
    const m = fr.m;
    out.push({
      plant: hangerOf(leafy ? 'vine' : 'root', L),
      at: w,
      turn: Math.atan2(m[4]! * c + m[5]! * q, m[0]! * c + m[1]! * q),
      size,
      form: v % 3,
      own: (v * 0.618) % 1,
    });
  };
  for (let k = 0; k < n; k++) {
    const g = (k + R.u()) / n * TAU;
    const good = sat(0.5 + 1.2 * noise(Math.cos(g) * 4, Math.sin(g) * 4, i.seed, 3));
    if (R.u() > good * 1.15) {
      R.u();
      continue;
    }
    const c = Math.cos(g);
    const q = Math.sin(g);
    const rim = B.rim(g);
    const deep = R.u() ** 2.2 * i.T * 0.30;
    const z = -0.02 * i.R - deep;
    let r = rim * 1.25;
    for (let u = 0; u < 60 && B.f(r * c, r * q, z) <= 0; u++) r -= rim * 0.012;
    if (r < 0.3 * rim) continue;
    const leafy = R.u() < 0.72 - 0.5 * deep / (0.3 * i.T);
    const len = leafy ? mix(3, 0.14 * i.R + 16, R.u() ** 1.5) : mix(2, 14, R.u() ** 1.6);
    put(leafy, Math.min(55, len), r, c, q, z, mix(0.85, 1.15, R.u()));
    if (good <= 0.55) continue;
    const more = Math.floor(R.u() ** 1.4 * 9 * good);
    for (let j = 1; j <= more; j++) {
      const g2 = g + (j & 1 ? 1 : -1) * j * mix(0.25, 0.75, R.u()) / rim;
      const c2 = Math.cos(g2);
      const q2 = Math.sin(g2);
      let r2 = r * 1.05 + 1;
      for (let u = 0; u < 24 && B.f(r2 * c2, r2 * q2, z) <= 0; u++) r2 -= 0.004 * rim + 0.1;
      put(leafy, Math.min(60, len * mix(0.5, 1.25, R.u()) * (1.15 - 0.06 * j)), r2, c2, q2, z, mix(0.85, 1.15, R.u()));
    }
  }
  return out;
}
