import { gravityCm3GS2, lightSpeedCmS, solarMassG, stefanErgCm2SK4 } from '../../../../core/physics/constants';
import { type Vector3, innerPoint, tideRadius, fall } from '../../../../core/physics/orbits/roche';
import { type StarAsk, skinPotential, type DiscShape, meanPull } from './star';
import { type Feeds, feedingState, fieldReach } from '../../../../universe/systems/stars/feeding/record';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../core/physics/light/planck';

// source: cloud/compact-look-4, compact-look/feed2.py System and scenes3.py
export const HEATS = 512, WAY = 434, NETS = 160, LEVELS = 3;
const G = gravityCm3GS2, SUN = solarMassG, SIGMA = stefanErgCm2SK4, C = lightSpeedCmS;
export const TAU = 2 * Math.PI;
export interface Pair { a: number; q: number; set: Record<string, number>; mag: Vector3; axis: Vector3; heats: Float32Array; way: Float32Array; near: Float32Array; ask: StarAsk; light: { r: Float64Array; T: Float64Array }; watts: number }
const interp = (x: number, xs: ArrayLike<number>, ys: ArrayLike<number>) => { const n = xs.length; if (x <= xs[0]!) return ys[0]!; if (x >= xs[n - 1]!) return ys[n - 1]!; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = lo + hi >> 1; if (xs[m]! <= x) lo = m; else hi = m; } const f = (x - xs[lo]!) / Math.max(xs[hi]! - xs[lo]!, 1e-300); return ys[lo]! * (1 - f) + ys[hi]! * f; };
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const slopes = (v: Float64Array) => v.map((_, i) => i === 0 ? v[1]! - v[0]! : i === v.length - 1 ? v[i]! - v[i - 1]! : (v[i + 1]! - v[i - 1]!) / 2);
export function pairOf(f: Feeds, seed: number): Pair {
  const { eater, giver, hours } = f, s = feedingState(f), q = giver.mass / eater.mass, a = Math.cbrt(G * SUN * (eater.mass + giver.mass) * (hours * 3600) ** 2 / (4 * Math.PI ** 2)), xl = innerPoint(q), rd = s.wide * tideRadius(q), r1 = eater.radius * 100, soft = s.look;

  let way = fall(q, .05 * rd); const r = way.map(p => Math.hypot(p[0], p[1])), turnsBack = r.findIndex((x, i) => i > 0 && x > r[i - 1]!); if (turnsBack > 0) way = way.slice(0, turnsBack - 1 || 1);
  const n = way.length, L = new Float64Array(n), tf = new Float64Array(n), speed = way.map(p => Math.hypot(p[2], p[3])); let hitAt = way.findIndex(p => Math.hypot(p[0], p[1]) < rd); if (hitAt < 0) hitAt = 0;
  for (let i = 1; i < n; i++) { const ds = Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1]); L[i] = L[i - 1]! + ds; tf[i] = tf[i - 1]! + ds / Math.max(.5 * (speed[i]! + speed[i - 1]!), .3); }
  const col = (k: number) => Float64Array.from(way, p => p[k]!), xs = [col(0), col(1), col(2), col(3)], wid = Float64Array.from(way, (p, i) => clamp(1.1 - .8 * (xl - Math.hypot(p[0], p[1])) / xl, .45, 1.1) * (1 + .5 * Math.exp(-L[i]! / .02)));
  const px = new Float64Array(WAY), py = new Float64Array(WAY), pv = new Float64Array(WAY), pt = new Float64Array(WAY), pw = new Float64Array(WAY), lead = WAY - 420;
  for (let i = 0; i < 420; i++) { const g = L[n - 1]! * i / 419, o = i + lead; px[o] = interp(g, L, xs[0]!); py[o] = interp(g, L, xs[1]!); pv[o] = Math.hypot(interp(g, L, xs[2]!), interp(g, L, xs[3]!)); pt[o] = interp(g, L, tf); pw[o] = interp(g, L, wid); }

  for (let i = 0; i < lead; i++) { const back = .07 + (.004 - .07) * i / (lead - 1); px[i] = px[lead]! + back; py[i] = py[lead]!; pv[i] = .15; pt[i] = pt[lead]! - back / .3; pw[i] = pw[lead]!; }
  const dx = slopes(px), dy = slopes(py), path = new Float32Array(8 * WAY); for (let i = 0; i < WAY; i++) { const l = Math.hypot(dx[i]!, dy[i]!), v = Math.max(pv[i]!, .15); path.set([px[i]!, py[i]!, dx[i]! / l * v, dy[i]! / l * v, pt[i]!, pw[i]!, 0, 0], 8 * i); }
  const near = new Float32Array(NETS * NETS), reach = (3.6 * soft.stW + .009) ** 2; for (let j = 0; j < NETS; j++) for (let i = 0; i < NETS; i++) { const X = -.3 + (i + .5) / NETS * 1.3, Y = -.4 + (j + .5) / NETS * .7; let best = 1e9, at = -1; for (let k = 0; k < WAY; k++) { const D = (X - px[k]!) ** 2 + (Y - py[k]!) ** 2; if (D < best) { best = D; at = k; } } near[j * NETS + i] = best < reach ? at : -1; }

  const bare = eater.kind === 'neutron star', edge = bare ? Math.max(r1 * (f.burst ? 2.3 * Math.round(10 * f.burst.push) / 10 : 1), fieldReach(f) * a) : r1, rin = edge / a, r0 = edge > 1.5 * r1 ? .75 * edge : r1, x = Float64Array.from({ length: HEATS }, (_, i) => Math.exp(-i * 13.8155 / (HEATS - 1))), rc = x.map(v => v * rd * a), lx = f.point ?? 0, k4 = 1 + 6 * soft.heat ** 2, rub = rc.map(c => 3 * G * SUN * eater.mass * s.rate / (8 * Math.PI * c ** 3) * Math.max(1 - Math.sqrt(Math.min(r0 / c, 1)), .02)), lit = x.map((v, i) => lx * .5 / (4 * Math.PI * rc[i]! ** 2) * soft.hr * 3 * v ** .25 * .25);
  if (s.flat) x.forEach((v, i) => { rub[i] = SIGMA * (s.flat! * v ** -.35) ** 4; });
  const T0 = x.map((_, i) => ((rub[i]! + lit[i]!) / SIGMA) ** .25), spotPower = G * SUN * eater.mass * f.rate / (2 * rd * a), spot = s.spot ?? clamp((spotPower / (SIGMA * 2 * (.3 * rd * a) * (.1 * rd * a))) ** .25, 6500, 22000), glowing = rc.map(c => c >= edge * .999 ? 1 : 0); let ring = 0; for (let i = 1; i < HEATS; i++) ring += .5 * (glowing[i]! * SIGMA * T0[i]! ** 4 * TAU * rc[i]! + glowing[i - 1]! * SIGMA * T0[i - 1]! ** 4 * TAU * rc[i - 1]!) * (rc[i - 1]! - rc[i]!);

  const uv = eater.kind === 'white dwarf' ? 2 * ring * 2 : 0, sq = 4 * Math.PI * a * a * SIGMA, xl4 = skinPotential(q, xl), phi = Math.atan2(way[hitAt]![1], way[hitAt]![0]);
  const mag = s.catch, lean = f.lean ?? .47, about = f.leanAt ?? .62, axis: Vector3 = [Math.sin(lean) * Math.cos(about), Math.sin(lean) * Math.sin(about), Math.cos(lean)], rs = Array.from({ length: WAY }, (_, i) => Math.hypot(px[i]!, py[i]!)), firstUnder = (v: number, none: number) => { const i = rs.findIndex(y => y < v); return i < 0 ? none : i; };
  const disc: DiscShape | null = soft.tau > 0 ? { rd, hr: soft.hr, tau: soft.tau, shock: soft.shock, bulge: soft.bulge, phi, warp: 0, warpAt: .6, soft: true, wave: soft.wave > 0 } : null;
  return { a, q, mag: axis, axis, heats: Float32Array.from(T0, v => v / k4 ** .25), way: path, near, light: { r: rc, T: T0.map((v, i) => v * glowing[i]!) }, watts: lx + uv,
    ask: { q, kelvin: giver.kelvin, seed: seed % 65536, cover: giver.kelvin < 6900 ? .13 : 0, spot: .052, disc, point: .5 * lx / sq, ring: .5 * uv / sq },
    set: { q, rd, hr: soft.hr, tau: soft.tau, tex: soft.tex, heat: soft.heat, shock: soft.shock, bulge: soft.bulge, phi, ri: .97 * rd, spot, spray: soft.spray, warp: 0, warpAt: .6, wind: soft.wind, line: soft.line, stW: soft.stW, stTau: soft.stTau, stT: soft.stT ?? clamp(.52 * spot, 4300, 9000), rin, rwd: eater.kind === 'white dwarf' ? rin : 0, star: bare ? r1 / a : 0, reach: edge / r1, strength: Math.min(f.rate / 1e18, 2), twd: eater.kelvin, pot0: xl4, xl1: xl,
      lit: clamp(lit[0]! / (rub[0]! + lit[0]!), 0, 1), t2: giver.kelvin, m: G * SUN * eater.mass / (C * C) / a, grav: meanPull(q), dtex: soft.dtex, levels: LEVELS, bends: eater.kind === 'white dwarf' ? 0 : 1, gm: 1 / Math.sqrt(1 + q), mag, magW: .1, magA: .032, magT: 12500, magS: .35, mag0: firstUnder(1.12 * mag, 0), mag1: Math.max(firstUnder(.56 * mag, WAY - 2), 1), stride: 1, soft: 1, wave: soft.wave, stLit: .5 * (lx + .6 * uv) / sq, fine: 1, seed: seed % 65536, path: WAY } };
}
export function innerLight(p: Pair, bands: Bands): Vector3 {
  const at = (T: number, c: number) => T < 500 ? 0 : bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0), { r, T } = p.light, a = p.a;
  return [0, 1, 2].map(c => { let s = 0, had = at(T[0]!, c) * TAU * r[0]! / a; for (let i = 1; i < r.length; i++) { const now = at(T[i]!, c) * TAU * r[i]! / a; s += .5 * (now + had) * (r[i - 1]! - r[i]!) / a; had = now; } return Math.PI * s; }) as Vector3;
}
