import { add, blank, camera, clumpNormal, cross, dot, enc, fbm3, hitBall, hitClump, hitLand, land, len, mul, noise3, norm, relief, smooth, tree, type Ball, type Cam, type Eye3, type Land, type Look, type Tree, type V } from './solid';
import { name, unit } from '../../src/engine/drawn/placement/chance';
import type { P3, Skin } from '../../src/engine/drawn/marks/hatch';

export const RING = { in: 1.35, out: 2.25 };
export const POLE = norm([.18, -.42, .9]);
/** Ring brightness by radius: a gap and fine lanes. */
export const ringLight = (r: number) => r < RING.in || r > RING.out || (r > 1.92 && r < 1.99) ? 0 : (.55 + .35 * Math.sin(r * 31) * Math.sin(r * 11 + 1)) * smooth(RING.in, RING.in + .08, r) * (1 - smooth(RING.out - .05, RING.out, r));
export const planet = (sun: V, ringed = true) => ({ sun, ringed, ball: { at: [0, 0, 0] as V, r: 1, item: 1, rough: .16, albedo: (n: V) => { const s = dot(n, POLE), w = .1 * fbm3(5, n[0] * 2.2, n[1] * 2.2, n[2] * 2.2, 4); return .52 + .17 * Math.sin(s * 9 + 11 * w) + .5 * w; } } as Ball, moon: { at: [2.5, -.9, .95] as V, r: .16, item: 3, rough: .5, albedo: (n: V) => .5 + .35 * fbm3(9, n[0] * 3, n[1] * 3, n[2] * 3, 3) } as Ball });
export type PlanetScene = ReturnType<typeof planet>;
export function lookPlanet(s: PlanetScene, e: Eye3): Look {
  const L = blank(e.w, e.h), o = e.eye;
  for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) { const d = e.ray(x + .5, y + .5), i = y * e.w + x; let t = 1e9, item = -1, light = 0, direct = 0, n: V = [0, 0, 1];
    for (const b of [s.ball, s.moon]) { const h = hitBall(o, d, b); if (!h || h > t) continue; t = h; item = b.item; const g = norm(add(add(o, d, h), b.at, -1)); n = g; const m = relief(g, b.rough * .12, b.item), mu = Math.max(0, dot(m, s.sun)) * smooth(-.05, .06, dot(g, s.sun)); let sh = 1;
      if (b.item === 1 && s.ringed) { const p = mul(g, b.r), k = -dot(p, POLE) / (dot(s.sun, POLE) || 1e-6); if (k > 0) sh = 1 - .8 * ringLight(len(add(p, s.sun, k))); }
      if (b.item === 3 && hitBall(add(b.at, g, b.r * 1.01), s.sun, s.ball)) sh = 0;
      direct = mu * sh; light = b.albedo(g) * (direct * 1.25 + .006); }
    if (s.ringed) { const k = -dot(o, POLE) / dot(d, POLE); if (k > 0 && k < t) { const p = add(o, d, k), r = len(p), a = ringLight(r); if (a > .02) { const dark = hitBall(p, s.sun, s.ball) ? .03 : 1, v = .85 * dark; if (a > .28) { t = k; item = 2; n = POLE; } light = light * (1 - a) + a * v * .9; if (item === 2) direct = dark; } } }
    L.light[i] = enc(light); L.direct[i] = direct; L.dist[i] = item < 0 ? 0 : t; L.item[i] = item; L.normal.set(n, 3 * i); }
  return L;
}
const dir6 = (f: number, u: number, v: number): V => norm(([[1, u, v], [-1, v, u], [v, 1, u], [u, -1, v], [u, v, 1], [v, u, -1]] as V[])[f]!);
/** A ball's skin: six faces of a cube blown up, fixed to the ball. */
export function ballSkin(b: Ball, ways: ((p: P3, n: P3) => P3)[], want: Skin['want']): Skin { const nrm = (p: P3): P3 => norm(add(p, b.at, -1));
  return { roots: [0, 1, 2, 3, 4, 5].map(f => ({ u: f * 4 - 1, v: -1, size: 2, id: b.item * 100 + f })), place: (u, v) => { const f = Math.floor((u + 1) / 4); return add(b.at, dir6(f, u - 4 * f, v), b.r); }, normal: nrm, snap: p => add(b.at, nrm(p), b.r), scale: b.r * .72, ways, want }; }
export const along = (axis: V) => (_: P3, n: P3): P3 => { const c = cross(axis, n); return len(c) < 1e-4 ? [1, 0, 0] : norm(c); };
export const slanted = (axis: V, turn: number) => (_: P3, n: P3): P3 => { const a = along(axis)(_, n), b = cross(n, a); return norm(add(mul(a, Math.cos(turn)), b, Math.sin(turn))); };

export const nightSun = norm([.3, -.6, -.5] as V);
export interface LandScene { land: Land; trees: Tree[]; sun: V; clouds: { at: V; r: number; flat: number }[] }
export function landscape(seed = 5, sun: V = [.62, .75, .2]): LandScene {
  const lake = (x: number, y: number) => Math.hypot((x + 60) / 300, (y - 330) / 210);
  const l = land(seed, 6000, (x, y) => { const q = lake(x, y) + .22 * fbm3(seed, x / 160, y / 160, 0, 3), base = 11 * smooth(.95, 2.6, q) - 9 * (1 - smooth(.6, 1.02, q)) + 1.6 * smooth(.98, 1.1, q), hills = 60 * smooth(500, 1400, y) * (.6 + fbm3(seed + 1, x / 420, y / 420, 0, 4)), r = 1 - Math.abs(fbm3(seed + 2, x / 900, y / 900, 0, 5)) * 1.9, far = 640 * smooth(1300, 2700, y + .25 * x) * Math.max(0, r) ** 1.6; return base + hills + far + 2.2 * fbm3(seed + 3, x / 28, y / 28, 0, 3) * smooth(1, 1.3, q); }, 1100);
  const trees: Tree[] = []; for (let i = 0; i < 2600 && trees.length < 150; i++) { const x = (unit(name(seed, 1), i) - .5) * 1500, y = 55 + 1150 * unit(name(seed, 2), i) ** 1.6, z = l.at(x, y); if (z < 1.6 || Math.abs(x + 4) < 16 + .1 * y && y < 150) continue; if (noise3(3, x / 75, y / 75, 0) < .14) continue; trees.push(tree(x, y, z - .3, 6 + 15 * unit(name(seed, 3), i) ** 1.6, i)); }
  trees.push(tree(-19, 58, l.at(-19, 58) - .2, 23, 9001), tree(-33, 74, l.at(-33, 74) - .2, 15, 9002), tree(37, 88, l.at(37, 88) - .2, 15, 9003));
  return { land: l, trees, sun: norm(sun), clouds: [0, 1, 2, 3, 4, 5, 6].map(i => ({ at: [-300 + i * 230 + 120 * unit(4, i), 4200, 1330 + 60 * unit(5, i) + (i === 3 ? 110 : 0)] as V, r: 210 + 110 * unit(6, i), flat: .62 })) };
}
export const landEye = (w: number, h: number, dx = 0, dy = 0): Cam => ({ eye: [6 + dx, -20 + dy, 21], at: [6 + dx * .8, 330, 30], focal: w * .92, w, h });
export function lookLand(s: LandScene, e: Eye3): Look {
  const L = blank(e.w, e.h), o = e.eye, S = s.sun, sky = (d: V) => { const up = Math.max(d[2], 0), g = Math.max(0, dot(d, S)); return .34 + .3 * Math.exp(-up * 5) + .9 * g ** 260 + .34 * g ** 24 + .1 * g ** 5 - .1 * smooth(.1, .5, up); };
  const near = s.trees.map(t => ({ t, c: [t.at[0], t.at[1], t.at[2] + t.tall * .6] as V, r: t.tall * .62 }));
  const hitTrees = (p: V, d: V, far: number): [number, V, number] => { let t = far, n: V = [0, 0, 1], id = 0; for (const { t: q, c, r } of near) { const m = add(c, p, -1), k = dot(m, d); if (k < -r) continue; const a = dot(m, m) - k * k; if (a > r * r * 1.3 && k > r) { if (a > (r * 1.2 + 1) ** 2) continue; }
      for (const u of q.clumps) { const h = hitClump(p, d, u); if (h && h < t) { t = h; n = clumpNormal(add(p, d, h), u); id = q.id; } }
      const w = .035 * q.tall * .5, tx = q.at[0] - p[0], ty = q.at[1] - p[1], dh = Math.hypot(d[0], d[1]), kk = (tx * d[0] + ty * d[1]) / dh, off = Math.abs(tx * d[1] - ty * d[0]) / dh; if (off < w) { const h = kk / dh, z = p[2] + h * d[2]; if (h > 0 && h < t && z > q.at[2] && z < q.at[2] + q.tall * .6) { t = h; n = [0, -1, 0]; id = -q.id; } } } return [t, n, id]; };
  const lit = (p: V, n: V) => { const m = dot(n, S); if (m <= 0) return 0; if (hitLand(s.land, add(p, n, .6), S, 2500)) return 0; return hitTrees(add(p, n, .3), S, 260)[2] ? 0 : m; };
  const shade = (o: V, d: V, deep: boolean): [number, number, number, V, number] => { // light, distance, item, normal, direct
    const g = hitLand(s.land, o, d, 7000), [t, n, id] = hitTrees(o, d, g || 7000); let light = 0, far = 0, item = -1, nn: V = [0, 0, 1], direct = 0;
    if (id) { const p = add(o, d, t); direct = id > 0 ? lit(p, n) : 0; light = id > 0 ? .13 * (.32 + .3 * n[2] + 3.4 * direct + 1.1 * Math.max(0, dot(d, S)) ** 8 * .4) : .05; far = t; item = id > 0 ? 3 : 4; nn = n; }
    else if (g) { const p = add(o, d, g), h = s.land.at(p[0], p[1]); far = g; if (h <= .02) { item = 1; const wob = noise3(8, p[0] / 5, p[1] / 1.6, 0) * .05, r = norm([d[0] + wob, d[1], Math.abs(d[2]) + .03 + .5 * Math.abs(wob)]), f = .04 + .96 * (1 - Math.abs(d[2])) ** 5, q = deep ? shade([p[0], p[1], .05], r, false)[0] : sky(r); light = f * q + (1 - f) * .07; direct = 1; }
      else { nn = s.land.slope(p[0], p[1]); direct = lit([p[0], p[1], h], nn); light = .3 * (.3 + .2 * nn[2] + 4.6 * direct); item = 2; } }
    else { light = sky(d); let c = 0; for (const u of s.clouds) { const h = hitClump(o, d, u); if (h) { const m = clumpNormal(add(o, d, h), u); c = 1; light = Math.max(.36 + .25 * m[2] + .5 * Math.max(0, dot(m, S)), 0) + .25 * Math.max(0, dot(d, S)) ** 6; nn = m; far = h; break; } } item = c ? 6 : -1; if (!c) far = 0; return [light, far, item, nn, 1]; }
    const haze = 1 - Math.exp(-far / 2600 * (1 + .6 * Math.max(0, dot(d, S)) ** 4)); return [light * (1 - haze) + haze * sky(norm([d[0], d[1], .03])) * .93, far, item, nn, direct]; };
  for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) { const i = y * e.w + x, [l, t, it, n, d] = shade(o, e.ray(x + .5, y + .5), true); L.light[i] = enc(l * .92); L.dist[i] = t; L.item[i] = it; L.normal.set(n, 3 * i); L.direct[i] = d; }
  return L;
}
