// source: cloud/buildings 18d744f11 living-places/build.ts
import { Scene, type Vector3, mix, noise, sat, scale, smooth } from '../living-ground/kit.ts';
import type { Draw, Stem } from '../../../life/flora/places/place';
import { draw } from '../living-ground/trees';
import { water } from '../living-ground/water';
import { leafColour, season } from '../../../life/flora/places/light';
import { BUSHES, SPECIES } from '../../../life/flora/growth/species';
import type { Look } from '../../../life/flora/growth/tree';
import type { View } from '../living-ground/views.ts';
import { type Country, type Ground, country, earth, rockTone } from '../../../life/flora/sites/causes/land';
import { type Recipe, type Wood, wood } from './stand.ts';
import { closure, grow, litterMass } from '../../../life/flora/sites/causes/cause';
import { carpet, type Carpet } from './carpet.ts';
import { Crowns, tiles } from './far.ts';
import { sheet } from './skin.ts';
import { stones, traces, underTrees } from '../../../life/flora/places/between';
import { type Living, life } from './moving.ts';
import { type WindAt, lean, shear } from '../living-ground/plants/sway.ts';

export interface Placed {
  ground: Ground; wood?: Recipe; herbs: string[]; much?: Record<string, number>; size?: Record<string, number>; more?: number;
  eye: [number, number]; high: number; to: [number, number]; fov?: number; open?: number;
  look?: Look; looks?: (s: Stem) => Look; stones?: { much: number; max?: number; col?: Vector3 };
  traces?: Partial<Parameters<typeof traces>[3]>;
  soil?: Vector3; rock?: Vector3 | null; litter?: number; moss?: number; turf?: number; turfTone?: Vector3;
  crop?: number; clear?: number; path?: (x: number, y: number) => number;
  trees?: number; end?: number; near?: Draw['near']; carpet?: Partial<Carpet>; body?: Vector3; rip?: number;
  tint?: (x: number, y: number, z: number, slope: number, c: Vector3, fp: number) => Vector3;
  living?: Living; breeze?: WindAt; browse?: number; view?: Record<string, number | number[]>;
  extra?: (sc: Scene, L: Country, W: Wood | null, eye: Vector3) => void;
  bump?: number; at?: Vector3; keep?: (s: Stem) => boolean; room?: number; far?: boolean; snow?: number;
}
const lerp = (a: Vector3, b: Vector3, t: number): Vector3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export interface Built extends View { counts: Record<string, unknown>; wood: Wood | null; land: Country; again: (t: number) => void }
export function build(P: Placed, t = 0): Built {
  const sc = new Scene(), L = country(P.ground), c = L.cause, R1 = P.trees ?? 220, end = P.end ?? 16000;
  const f = closure(c), counts: Record<string, unknown> = {};
  let W: Wood | null = null, [ex, ey] = P.at ? [P.at[0], P.at[1]] : P.eye;
  const cover = (x: number, y: number) => (P.wood?.where?.(x, y) ?? 1) * (L.land?.(x, y) ?? 1);
  if (P.wood) {
    const r = R1 + 34; W = wood(L, P.wood, ex - r, ey - r, ex + r, ey + r);
    if (P.open && !P.at) {
      let best = -1e9, bx = ex, by = ey;
      for (let k = 0; k < 500; k++) {
        const a = k * 2.399963, d = 1.6 * Math.sqrt(k), x = P.eye[0] + d * Math.cos(a), y = P.eye[1] + d * Math.sin(a);
        let m = 1e9;
        for (const s of W.stems) {
          const q = Math.hypot(s.x - x, s.y - y)
            - (s.bush ? s.R * 1.1 : s.S.D * s.age + (s.age < 0.35 || s.S.form === 'whorl' ? s.R * 1.05 : 0.5));
          if (q < m) m = q;
        }
        for (const q of W.fallen) {
          for (let i = 0; i <= 8; i++) {
            m = Math.min(m, Math.hypot(q.x + Math.cos(q.turn) * q.L * i / 8 - x, q.y + Math.sin(q.turn) * q.L * i / 8 - y) - q.r);
          }
        }
        if (L.water !== undefined && L.at(x, y).z < L.water + 0.05) continue;
        let shut = 0; const A0 = P.to[0] * Math.PI / 180, h0 = (P.fov ?? 60) * Math.PI / 360;
        for (const s of W.stems) {
          const u = s.x - x, w = s.y - y, r = Math.hypot(u, w); if (r > 13) continue;
          let q = Math.abs(Math.atan2(w, u) - A0) % (2 * Math.PI); if (q > Math.PI) q = 2 * Math.PI - q;
          if (P.room && r < P.room && s.age < 0.5 && !s.snag) continue;
          const big = s.bush || s.age < 0.35 || s.S.form === 'whorl' ? s.R : s.S.D * s.age * 0.5 + 0.15;
          if (q < h0 + big / r) shut += Math.min(2 * h0, 2 * big / Math.max(r, 0.5)) / (2 * h0) * (r < 7 ? 1 : 0.4);
        }
        const v = Math.min(m, P.open) - d * 0.012 - 3.5 * Math.min(2, shut);
        if (v > best) { best = v; bx = x; by = y; }
      }
      [ex, ey] = [bx, by];
    }
  }
  const z0 = L.high(ex, ey, 0.1), eye: Vector3 = P.at ?? [ex, ey, z0 + P.high];
  const a = P.to[0] * Math.PI / 180, e = P.to[1] * Math.PI / 180, fov = P.fov ?? 60;
  const half0 = fov * Math.PI / 360, tv = Math.tan(half0) / 1.6, dn = Math.cos(e) + Math.sin(e) * tv;
  const half = dn > 0.05 ? Math.min(Math.PI, Math.max(half0, Math.atan2(Math.tan(half0), dn) + (e < -0.35 ? 0.05 : 0))) : Math.PI;
  const cs = Math.cos(half + 0.12), ca = Math.cos(a), sa = Math.sin(a), look = P.look ?? {}, looks = P.looks ?? (() => look);
  const in1 = (x: number, y: number) => Math.hypot((Math.floor(x / 32) + 0.5) * 32 - ex, (Math.floor(y / 32) + 0.5) * 32 - ey) < R1;
  let trees: Stem[] = [], t0 = 0;
  if (W) {
    const kept = W.stems.filter(s => {
      const x = s.x - ex, y = s.y - ey, r = Math.hypot(x, y);
      const minR = s.bush ? 0.5 + s.R * 0.8 : s.S.D * s.age * 0.6 + (s.age < 0.3 ? 0.9 + s.R * 0.4 : 0.6);
      return in1(s.x, s.y) && (P.high > 30 || r > minR)
        && (r < 45 || (x * ca + y * sa) / r > cs - 0.02 - 12 / r)
        && (P.keep?.(s) ?? true) && !(P.room && r < P.room && !s.snag && s.age < 0.5);
    });
    trees = kept; t0 = sc.ni;
    const d = draw(sc, kept, { eye, look, looks, near: P.near ?? [16, 55, 130, 420], browse: P.browse });
    counts.trees = d.n; counts.treeTriangles = d.tris; counts.stems = kept.length;
    if (P.far !== false) {
      const T = tiles(sc, L, P.wood!, {
        eye, dir: a, half, r0: R1, r1: end, look: looks, crowns: new Crowns(sc),
        high: (x, y) => L.high(x, y, 20) - (Math.hypot(x, y) > 3000 ? (x * x + y * y) / 1.274e7 : 0),
        share: (x, y) => {
          const p = L.at(x, y), sl = Math.hypot(p.gx, p.gy);
          if (L.water !== undefined && p.z < L.water + 0.4 || L.bank && L.bank(x, y) < 14) return 0;
          const cc = P.wood!.kinds.length
            ? closure({ ...c, T: p.T, wet: p.wet, soil: p.soil }) / Math.max(0.01, f)
            : smooth(c.T - 4.5, c.T - 0.8, p.T) * smooth(0.1, 0.3, p.soil) * smooth(-0.9, 0.5, noise(x / 85, y / 85, 5, L.seed));
          return sat(cover(x, y) * Math.min(1, cc) * smooth(1.3, 0.7, sl));
        },
      });
      counts.squares = T.count; counts.treesInSquares = T.trees;
    }
  }
  const light = W ? W.light : () => 1, path = P.path ?? (() => 0), snow = P.snow ?? 0;
  const lie = { eye, dir: a, half, look };
  if (W && P.high < 30) counts.under = underTrees(sc, L, W, { ...lie, leaves: snow > 0.5 ? 0 : P.litter });
  if (P.stones) counts.stones = stones(sc, L, { ...lie, ...P.stones });
  if (P.high < 30) counts.traces = traces(sc, L, W, { ...lie, path: P.path, ...(P.traces ?? {}) });
  const soil = P.soil ?? earth(c);
  const mould: Vector3 = lerp([0.115, 0.074, 0.042], [0.060, 0.042, 0.027], smooth(0.35, 0.75, c.wet));
  const mossy: Vector3 = [0.062, 0.088, 0.022];
  const main = SPECIES[P.wood?.kinds[0]?.name ?? 'oak'] ?? BUSHES[P.wood?.kinds[0]?.name ?? 'hazel']!;
  const g0 = leafColour(season({ chl: 25, car: 9, ant: 0, brown: 0.05 }, Math.min(0.6, look.autumn ?? 0), 0), look.star).refl;
  const green = scale(g0, 0.62), lm = Math.min(1, litterMass(c) * (P.litter ?? 1)), farE = P.carpet?.far ?? 400;
  void main; void grow;
  counts.groundTriangles = sheet(sc, {
    eye: [ex, ey, z0], dir: a, half, r1: end * 1.6, r0: Math.max(0.25, P.high * 0.22),
    rings: P.high > 30 ? 1500 : end > 20000 ? 1250 : 820, bump: P.bump ?? 0.03,
    high: (x, y, fp) => L.high(x, y, fp) - (path(x, y) && fp < 0.5 ? 0.035 * path(x, y) : 0),
    colour: (x, y, z, gx, gy, fp) => {
      const sl = Math.hypot(gx, gy), r = Math.hypot(x - ex, y - ey), l = r < R1 ? light(x, y) : 1 - 0.8 * f * cover(x, y);
      const n = noise(x / 2.3, y / 2.3, 1, 9) * (fp < 1.2 ? 1 : 0)
        + noise(x / 11, y / 11, 1, 10) * (fp < 6 ? 1 : 0) + noise(x / 75, y / 75, 1, 11);
      const d = r < 60 ? noise(x / 0.33, y / 0.33, 2, 12) : 0;
      let v = scale(soil, 1 + 0.16 * n + 0.10 * d);
      const under = sat(1.3 - 1.5 * l) * lm; v = lerp(v, scale(mould, 1 + 0.25 * d), under);
      const mo = smooth(0.55, 0.85, c.wet) * smooth(-0.1, 0.6, n * 0.5 + 0.35 * d + 0.4 * (c.wet - 0.5)) * smooth(18, 6, c.T);
      v = lerp(v, mossy, 0.6 * mo);
      if (P.moss) {
        v = lerp(v, scale(mossy, 0.85 + 0.25 * d + 0.15 * n),
          P.moss * smooth(-1.1, 0.1, 0.6 * n + 0.6 * d + 2 * (P.moss - 0.5)) * (1 - path(x, y)));
      }
      v = lerp(v, scale(soil, 1.25), path(x, y) * 0.8);
      const gr = smooth(farE * 0.55, farE, r) * smooth(0.12, 0.4, c.wet) * smooth(1.2, 0.7, sl) * (P.herbs.length ? 1 : 0);
      v = lerp(v, scale(green, 1 + 0.2 * n), gr * 0.8);
      const w = L.water !== undefined ? smooth(0.5, 0.0, z - L.water) : L.bank ? smooth(3, 0, L.bank(x, y)) : 0;
      v = scale(v, 1 - 0.45 * w);
      if (P.turf) {
        const tf = P.turf * smooth(-1.6, 0.2, n * 0.7 + 0.5 * d + 2.2 * (P.turf - 0.5))
          * smooth(1.0, 0.75, sl) * (1 - under) * (1 - path(x, y)) * (1 - w);
        v = lerp(v, scale(P.turfTone ?? scale(green, 0.62), 1 + 0.16 * n + 0.16 * d), tf);
      }
      const rock = smooth(0.84, 1.0, sl + 0.10 * n + 0.10 * d);
      if (rock > 0 && P.rock !== null) v = lerp(v, rockTone(x, y, z, fp, P.rock), rock);
      return P.tint ? P.tint(x, y, z, sl, v, fp) : v;
    },
  });
  if (L.water !== undefined) water(sc, L.water, 9000, eye, P.body, P.rip); P.extra?.(sc, L, W, eye);
  const still = sc.ni, air = P.breeze;
  const again = (t: number): void => {
    sc.ni = still;
    if (air) {
      trees.forEach((s, i) => {
        const q = shear(s.S, s.S.D * s.age, s.S.H * Math.min(1, s.age ** 0.5), air, s.x, s.y, t);
        sc.lean(t0 + i, q[0] * 1.6, q[1] * 1.6);
      });
    }
    const k = carpet(sc, L, {
      kinds: snow > 0.6 ? P.herbs : P.herbs, much: P.much, size: P.size, more: P.more,
      light, look, eye, dir: a, half, clear: P.clear, crop: P.crop,
      sway: air ? (x, y, h) => lean(air, x, y, t, h) : undefined,
      keep: (x, y) => 1 - 0.93 * path(x, y), ...P.carpet,
    });
    counts.plants = k.plants; counts.patches = k.patches; counts.plantsInPatches = Math.round(k.hidden);
    if (P.living) counts.living = life(sc, L, W, { ...P.living, wind: air ?? P.living.wind, eye, dir: a, half }, t);
  };
  again(t);
  return {
    scene: sc, counts, wood: W, land: L, again,
    view: {
      size: [1600, 1000], eye, look: [eye[0] + ca * Math.cos(e), eye[1] + sa * Math.cos(e), eye[2] + Math.sin(e)],
      fov, spp: 20, sun: [215, 40], auto: 1, clamp: W && f > 0.6 && P.high < 30 ? 1.0 : 4,
      haze: 0.12, stops: 0, ...(snow ? { snow } : {}), ...P.view,
    },
  };
}
