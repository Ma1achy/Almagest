import { broken } from '../../../../core/result';
// source: cloud/buildings 18d744f11 living-places/carpet.ts
import { type Affine, type Part, Rand, Scene, TAU, type Vector3, along, hash4, mix, noise, sat, smooth, unit } from '../living-ground/kit.ts';
import { WANTS, type Spot } from '../../../life/flora/places/place';
import { plant } from '../../../life/flora/herbs/plants';
import type { Look } from '../../../life/flora/growth/tree';
import type { Country } from '../../../life/flora/sites/causes/land';
import type { Land } from './stand.ts';
import { clumps, even } from './points.ts';
const soft = (R: Rand): number => R.u() + R.u() - 1;
const bell = (x: number) => Math.exp(-0.5 * x * x), U = (id: number, k: number) => (hash4(id, k, 5, 3) & 0xffffff) / 0x1000000;
export interface Carpet {
  kinds: string[]; much?: Record<string, number>; size?: Record<string, number>;
  light: (x: number, y: number) => number; look?: Look; eye: Vector3; dir: number; half: number;
  near?: number; far?: number; clear?: number; more?: number;
  sway?: (x: number, y: number, h: number) => [number, number];
  keep?: (x: number, y: number) => number; crop?: number;
}
interface PatchSet { v: { id: number; n: number; parts: Part[] }[]; f: number; small: null | (() => PatchSet) }
const TALL: Record<string, number> = {
  meadow: 1.5, parsley: 1.6, thistle: 1.6, reed: 1.6, cattail: 1.6, loosestrife: 1.2, fireweed: 1.2,
  sorrel: 1.2, campion: 0.8, feathergrass: 0.7, bracken: 1.0, foxglove: 1.4, knapweed: 0.7,
  meadowsweet: 1.2, nettle: 1, heliconia: 1.2, ginger: 1.2, philodendron: 0.9, yarrow: 0.6, poppy: 0.6,
};
const TALLER: Record<string, number> = {
  reed: 4, cattail: 4, feathergrass: 3, loosestrife: 5, fireweed: 5, meadow: 2,
  bracken: 5, heather: 2, 'reindeer-lichen': 1, sphagnum: 1,
};
const MAT = new Set([
  'sward', 'fescue', 'meadow', 'lawn', 'moss', 'feather-moss', 'haircap', 'needles',
  'reindeer-lichen', 'sphagnum', 'bilberry', 'heather', 'feathergrass', 'tussock', 'sedge', 'lichen', 'reed',
]);
const WET: Record<string, number> = {
  reed: 0.8, cattail: 0.6, 'water-lily': 1.6, iris: 0.12, sedge: 0.12, 'marsh-marigold': 0.08, horsetail: 0.35, samphire: 0.05,
};
export function thrive(name: string, q: number, L: Land, p: Spot, x: number, y: number, light: number): number {
  const W = WANTS[name]!;
  if (L.water !== undefined) {
    const deep = L.water - p.z;
    if (name === 'water-lily') { if (deep < 0.15) return 0; } else if (deep > (WET[name] ?? -0.03)) return 0;
  }
  if (L.bank && !(name in WET)) {
    if (L.bank(x, y) < 0.4 + 0.5 * U(Math.round(x * 97 + y * 31), 4)) return 0;
  }
  const k = bell((p.wet - W.wet[0]) / W.wet[1]) * bell((light - W.light[0]) / W.light[1])
    * bell((p.T - W.T[0]) / W.T[1]) * smooth(0, 0.2, p.soil) * smooth(1.7, 0.8, Math.hypot(p.gx, p.gy));
  if (k < 0.01) return 0;
  const n = noise(x / W.patch + q * 7.7, y / W.patch, q * 1.3, L.seed + 5)
    + 0.5 * noise(x / W.patch * 3.1, y / W.patch * 3.1 + q, q, L.seed + 6);
  return k * (0.10 + 0.90 * smooth(-0.25, 0.4, n));
}
export function carpet(sc: Scene, L: Country, o: Carpet): { plants: number; patches: number; hidden: number } {
  const N = o.near ?? 20, F = o.far ?? 400, e = o.eye, cx = Math.cos(o.dir), cy = Math.sin(o.dir);
  const cs = Math.cos(Math.min(3.1, o.half + 0.12));
  const look: Look = { star: o.look?.star, autumn: Math.min(o.look?.autumn ?? 0, 0.6) };
  const c = { plants: 0, patches: 0, hidden: 0 }, crop = o.crop ?? 1;
  const seen = (x: number, y: number, m: number) => {
    const a = x - e[0], b = y - e[1], r = Math.hypot(a, b);
    return r < m || (a * cx + b * cy) / r > cs;
  };
  const box = (r: number): [number, number, number, number] => {
    let x0 = e[0], y0 = e[1], x1 = e[0], y1 = e[1];
    for (let i = 0; i <= 16; i++) {
      const w = o.dir + (i / 8 - 1) * Math.min(3.14, o.half + 0.12);
      const x = e[0] + r * Math.cos(w), y = e[1] + r * Math.sin(w);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return [x0 - 3, y0 - 3, x1 + 3, y1 + 3];
  };
  const at = (p: Spot, x: number, y: number, a: number, s: number, name: string): Affine => {
    const m = along(unit([-p.gx * 0.45, -p.gy * 0.45, 1]), [Math.cos(a), Math.sin(a), 0], [x, y, (name === 'water-lily' ? L.water! : p.z) - 0.004], s);
    if (crop < 1) { m[2]! *= crop; m[6]! *= crop; m[10]! *= crop; }
    if (o.sway) { const w = o.sway(x, y, 0.5 * s); m[2]! += w[0] * s; m[6]! += w[1] * s; }
    return m;
  };
  const sets = new Map<string, PatchSet>();
  const eachCover = o.kinds.map(k =>
    WANTS[k]!.n * (o.more ?? 1) * (o.much?.[k] ?? 1) * ((WANTS[k]!.s ?? 1) * (o.size?.[k] ?? 1)) ** 2 * (TALLER[k] ?? 1),
  ).sort((a, b) => b - a);
  const weight = eachCover[Math.min(6, eachCover.length - 1)] ?? 0;
  o.kinds.forEach((name, q) => {
    const W = WANTS[name]; if (!W) broken('no such plant: ' + name);
    const dens = W.n * (o.more ?? 1) * (o.much?.[name] ?? 1), size = (W.s ?? 1) * (o.size?.[name] ?? 1);
    const few = dens < 1.5, reach = few ? N * 2.6 : N;
    const rings: [number, number, number][] = few ? [[0, reach, 1]] : [[0, Math.min(8, N), 1], [Math.min(8, N), N, 2]];
    for (const [r0, r1, f] of rings) {
      const fat = f === 1 || !MAT.has(name) ? 1 : 1.42, per = dens / (fat * fat), b = box(r1);
      const it = few
        ? clumps(L.seed + 40, 600 + q * 3, per * 1.5, 4.5, Math.max(0.25, W.patch * 0.14), ...b)
        : even(L.seed + 41, 600 + q * 3 + f, per * 1.25, ...b);
      for (const t of it) {
        const r = Math.hypot(t.x - e[0], t.y - e[1]);
        if (r < r0 || r >= r1 || r < (o.clear ?? 0.5) * (W.n > 15 ? 0.7 : 1) + (TALL[name] ?? 0) || !seen(t.x, t.y, 2.5)) continue;
        const p = L.at(t.x, t.y), k = thrive(name, q, L, p, t.x, t.y, o.light(t.x, t.y)) * (o.keep?.(t.x, t.y) ?? 1);
        if (U(t.id, 1) > k) continue;
        const z = Math.sqrt(-2 * Math.log(1 - U(t.id, 2))) * Math.cos(TAU * U(t.id, 3));
        const s = fat * size * Math.exp(0.28 * z) * (0.62 + 0.38 * smooth(0.05, 0.5, k));
        const y2 = noise(t.x / 6, t.y / 6, 3, 77), tone = 0.82 + 0.36 * U(t.id, 4), dry = U(t.id, 6) < 0.12 ? 1.25 : 1;
        sc.put(
          plant(sc, name, t.id & 3, few ? (r < 9 ? 1 : 2) : f, look),
          at(p, t.x, t.y, TAU * U(t.id, 5), s, name),
          [tone * (1 + 0.05 * y2) * dry, tone, tone * (1 - 0.04 * y2)],
        );
        c.plants++;
      }
    }
    const cover = dens * size * size * (TALLER[name] ?? 1);
    const P: [number, number, number, number, number][] = [[4.5, reach, Math.min(F, 90), few ? 2 : 4, 1], [14, Math.min(F, 90), F, 4, 4]];
    for (const [side, r0, r1, f, thin] of P) {
      if (r1 <= r0 || side > 10 && cover < weight) continue;
      const lib = squares(side, f, thin, few, dens, size, name, q), b = box(r1);
      for (let j = Math.floor(b[1] / side); j * side < b[3]; j++) for (let i = Math.floor(b[0] / side); i * side < b[2]; i++) {
        const h = hash4(i, j, 800 + q, L.seed);
        const x = (i + 0.5 + 0.3 * (U(h, 1) - 0.5)) * side, y = (j + 0.5 + 0.3 * (U(h, 2) - 0.5)) * side;
        const r = Math.hypot(x - e[0], y - e[1]), edge = 1 + 0.16 * (U(h, 3) - 0.5);
        if (r < r0 * edge || r >= r1 * edge || !seen(x, y, side)) continue;
        lay(lib, x, y, side, h, name, q, r);
      }
    }
  });
  function squares(side: number, f: number, thin: number, few: boolean, dens: number, size: number, name: string, q: number): PatchSet {
    const key = `${name}/${side}/${f}`, was = sets.get(key); if (was) return was;
    const v = [0, 1, 2].map(v => {
      const R = new Rand(hash4(v, q, side * 8, L.seed));
      const fat = !MAT.has(name) ? (thin > 1 ? 1.35 : 1) : few ? Math.sqrt(thin) * 0.9 + 0.1 : f === 4 ? 1.9 * Math.sqrt(thin) ** 0.8 : 1.4;
      const n = Math.max(1, Math.min(1100, Math.round(dens * side * side / (fat * fat)))), parts: Part[] = [];
      for (let i = 0; i < n; i++) {
        const id = plant(sc, name, i & 3, f, look), s = fat * size * (0.6 + 0.8 * R.u()), a = R.u() * TAU;
        const tone = 0.8 + 0.4 * R.u(), hgt = s / fat ** 0.55;
        parts.push({
          mesh: sc.obj[id]![0]!.mesh!,
          m: [Math.cos(a) * s, -Math.sin(a) * s, 0, side * soft(R), Math.sin(a) * s, Math.cos(a) * s, 0, side * soft(R), 0, 0, hgt, 0],
          tint: [tone, tone, tone],
        });
      }
      return { id: sc.object(parts), n: n * fat * fat, parts };
    });
    const o: PatchSet = { v, f, small: null };
    if (side > 10) o.small = () => squares(4.5, 4, 1, few, dens, size, name, q);
    sets.set(key, o); return o;
  }
  function lay(lib: PatchSet, x: number, y: number, side: number, h: number, name: string, q: number, r: number): void {
    const g = side * 0.95, C4 = [[-g, -g], [g, -g], [g, g], [-g, g]] as const, lily = name === 'water-lily';
    let cut = false;
    if (L.bank && Math.abs(L.bank(x, y)) < side * 1.35) cut = true;
    if (!cut && L.water !== undefined) {
      let lo = 1e9, hi = -1e9;
      for (const [a, b] of C4) { const z = L.high(x + a, y + b, 0.5); lo = Math.min(lo, z); hi = Math.max(hi, z); }
      if (lo < L.water + 0.03 && hi > L.water - 0.9) cut = true;
    }
    if (!cut) {
      const p = L.at(x, y);
      for (const [a, b] of C4) if (Math.abs(L.high(x + a, y + b, 0.5) - p.z - p.gx * a - p.gy * b) > 0.45 + 0.06 * side) cut = true;
    }
    if (cut && lib.small) {
      const s = side / 3;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) lay(lib.small(), x + i * s, y + j * s, 4.5, hash4(h, i + 2, j + 2, 9), name, q, r);
      return;
    }
    if (cut) {
      if (r > 160) return;
      const t = lib.v[Math.floor(U(h, 6) * 3)]!;
      for (const m of t.parts) {
        const X = x + m.m[3]!, Y = y + m.m[7]!, p = L.at(X, Y), id = hash4(Math.round(X * 50), Math.round(Y * 50), q, 5);
        if (U(id, 4) > thrive(name, q, L, p, X, Y, o.light(X, Y)) * (o.keep?.(X, Y) ?? 1) * 1.1) continue;
        const w = o.sway ? o.sway(X, Y, 0.5) : [0, 0] as const;
        sc.put(plant(sc, name, id & 3, lib.f, look), [
          m.m[0]!, m.m[1]!, w[0]! * m.m[10]!, X,
          m.m[4]!, m.m[5]!, w[1]! * m.m[10]!, Y,
          0, 0, m.m[10]! * crop, (lily ? L.water! : p.z) - 0.004,
        ], m.tint);
        c.plants++;
      }
      return;
    }
    const p = L.at(x, y), k = thrive(name, q, L, p, x, y, o.light(x, y)) * (o.keep?.(x, y) ?? 1);
    if (side > 10 && k < 0.45 && lib.small) {
      if (k < 0.02 || r > 260) return;
      const s = side / 3;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if (U(h, 20 + i + 3 * j) < 0.4) {
          const sx = x + (i + 0.5 * (U(h, 30 + i + 3 * j) - 0.5)) * s;
          const sy = y + (j + 0.5 * (U(h, 40 + i + 3 * j) - 0.5)) * s;
          lay(lib.small(), sx, sy, 4.5, hash4(h, i + 2, j + 2, 9), name, q, r);
        }
      }
      return;
    }
    if (U(h, 4) > k * 1.1) return;
    const a = Math.floor(U(h, 5) * 4) * Math.PI / 2 + 0.4 * (U(h, 8) - 0.5), C = Math.cos(a), S = Math.sin(a);
    const l = lib.v[Math.floor(U(h, 6) * 3)]!, y2 = noise(x / 6, y / 6, 3, 77), z = lily ? L.water! : p.z;
    const gx = lily ? 0 : p.gx, gy = lily ? 0 : p.gy, w = o.sway ? o.sway(x, y, 0.5) : [0, 0] as const;
    const tone = 0.88 + 0.24 * U(h, 7);
    sc.put(l.id, [C, -S, w[0]!, x, S, C, w[1]!, y, gx * C + gy * S, -gx * S + gy * C, crop, z - 0.02],
      [tone * (1 + 0.05 * y2), tone, tone * (1 - 0.04 * y2)]);
    c.patches++; c.hidden += l.n;
  }
  return c;
}
export { mix, sat };
