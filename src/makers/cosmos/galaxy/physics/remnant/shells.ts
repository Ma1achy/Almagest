// source: e0d9805e3 kinds/remnant/population.ts, cloud/variety-2
import * as det from '../../../../../core/math/det';
import type { KmPerSecond, HydrogenPerCm3, ErgPerSecond, MillionSolarLuminosities } from '../../laws/types';
import { random } from '../gas/clouds';
import { blastRadius, HA_PER_HB, opticalUntil, pulsarRadius } from '../../../../../core/physics/dynamics/remnant';
import { carryFront, FEW, sectorLight, type Surroundings } from '../nebular/regions/surroundings';

type V3 = [number, number, number];
export const ShellKind = { OLD: 0, BALMER: 1, EJECTA: 2, THREADS: 3, WIND: 4, BOW: 5 } as const;
export interface Shell {
  id: string; kind: number;
  centre: V3;
  radiusPc: number; ageKyr: number; speed: KmPerSecond; n: HydrogenPerCm3;
  ha: ErgPerSecond; o3: ErgPerSecond; n2: ErgPerSecond; s2: ErgPerSecond; synchrotron: MillionSolarLuminosities;
  nitrogen: number;
  cover: number; soft: number;
  slope: number; along: number;
  field: V3; axis: V3;
  stretch: number;
  key: number;
  around: Surroundings;
  object: number;
}

const normal = (seed: number, i: number, l: number) =>
  Math.sqrt(-2 * det.log(Math.max(1e-9, random(seed, i, l)))) * det.cos(2 * Math.PI * random(seed, i, l + 1));
const toward = (seed: number, i: number, l: number, hand: 1 | -1): V3 => {
  const z = 2 * random(seed, i, l) - 1, a = 2 * Math.PI * random(seed, i, l + 1), r = Math.sqrt(1 - z * z);
  return [r * det.cos(a), hand * r * det.sin(a), z];
};

export interface ShellPlace {
  readonly seed: number;
  readonly pc: number;
  readonly hand?: 1 | -1;
  around(at: V3): number;
  nitrogenAt(at: V3): number;
}
export interface Ended { readonly radius: number; readonly shells: Shell[]; readonly seen: 'spent' | 'hidden' | 'faint' | 'optical' }

export function shellLaws({ seed, pc, hand = 1, around, nitrogenAt }: ShellPlace) {
  const unit = (seed: number, i: number, l: number) => toward(seed, i, l, hand);
  const logn = (key: number, l: number, mid: number, sigma: number) => mid * det.exp(sigma * Math.max(-2.2, Math.min(2.2, normal(seed, key, l))));
  const times = (v: V3, s: number) => v.map(x => x * s) as V3;
  const plain = (centre: V3): Surroundings => ({ layer: { z: centre[2] / pc, height: 120 }, grain: 1 });
  const base = (key: number, centre: V3) => ({ centre, key, object: key, field: unit(seed, key, 40), axis: unit(seed, key, 42), stretch: 0, around: plain(centre),
    along: 0.18 + 0.5 * random(seed, key, 44), slope: 0.035 + 0.05 * random(seed, key, 45), synchrotron: 0, o3: 0, n2: 0, s2: 0, nitrogen: nitrogenAt(centre) });


  const causes = (key: number, centre: V3, n: HydrogenPerCm3, mass: number, size: number): Surroundings => {
    const u = (l: number) => random(seed, key, l), e = plain(centre), field = unit(seed, key, 40);
    e.grain = 0.7 + 0.7 * u(46);
    e.slope = { dir: unit(seed, key, 50), perPc: 1 / logn(key, 52, mass ? 35 : 60, 0.6) };
    if (u(54) < (mass ? 0.3 : 0.06)) {
      const radius = logn(key, 55, 12, 0.5), gap = Math.max(0.4 * size, 5) * det.pow(6, u(57));
      e.cloud = { at: times(unit(seed, key, 58), gap + radius), radius, ln: Math.min(6.5, Math.max(1.5, det.log(logn(key, 60, 120, 0.7) / n))) };
    }
    if (mass > 9) {
      const radius = Math.min(45, Math.max(1.5, 1.22 * mass - 9.2) * (1 + u(62))), runaway = u(63) < 0.2, way = unit(seed, key, 64);
      const off = runaway ? 0.8 : 0.85 * Math.min(1, logn(key, 66, 0.35, 0.6));
      const long = runaway ? 2.2 : 1 + 0.7 * u(68);
      const wide = runaway ? 0.5 * radius : radius;
      e.cavity = { at: times(way, -off * wide * (runaway ? long : 1)), radius: wide, axis: runaway ? way : field, long, depth: -2.5 - 2 * u(69), wall: 1.2 + 1.2 * u(70), thick: 0.06 + 0.08 * u(71) };
    } else if (!mass && u(72) < 0.12) {
      e.cavity = { at: times(unit(seed, key, 64), 5 * u(66)), radius: 8 + 10 * u(67), axis: field, long: 1 + 0.4 * u(68), depth: -2 - u(69), wall: 1.6, thick: 0.1 };
    }
    const keep = Math.min(1, (det.pow(((mass ? 6 : 1.4) / Math.max(1e-3, 0.145 * n * det.whole(size, 3))), 0.25)));
    e.lopsided = times(unit(seed, key, 78), keep * logn(key, 80, mass ? 0.55 : 0.18, 0.5));
    if (mass && u(82) < 0.08) e.jets = { axis: unit(seed, key, 83), ln: keep * (1.6 + 1.6 * u(85)) };
    return e;
  };
  // source: Two Maxwellians for pulsar kicks, 42% at 128 km/s and the rest at 298 km/s.
  const kick = (key: number) => { const s = random(seed, key, 90) < 0.42 ? 128 : 298; return s * det.hypot(normal(seed, key, 91), normal(seed, key, 93), normal(seed, key, 95)); };

  const explode = (key: number, centre: V3, mass: number, age: number, older: readonly { at: V3; radius: number }[] = []): Ended => {
    const ia = !mass, n = around(centre), shells: Shell[] = [];
    const E = det.exp(det.log(0.6) + 0.6 * Math.max(-1.5, Math.min(1.5, normal(seed, key, 2)))), M = ia ? 1.4 : mass > 30 ? 6 : Math.max(5, 0.75 * mass);
    if (age > 1.6 * opticalUntil(n, E)) return { radius: blastRadius(age, n, E, M), shells, seen: 'spent' };
    const b = base(key, centre), e = causes(key, centre, n, mass, blastRadius(age, n, E, M)), soft = 0.55 + 0.4 * random(seed, key, 11);
    const beside = older.map(o => ({ radius: o.radius, at: o.at.map((x, i) => (x - centre[i]!) / pc) as V3 })).sort((a, b) => det.hypot(...a.at) - a.radius - det.hypot(...b.at) + b.radius)[0];
    if (beside) e.neighbour = { at: beside.at, radius: Math.min(beside.radius, 0.85 * det.hypot(...beside.at)) };
    b.around = e;
    const f = carryFront(e, age, n, E, M, FEW), 
      // source: ESTIMATE, massive-star N-enriched wind
      nitrogen = b.nitrogen * (1 + (mass > 12 ? 2.5 * random(seed, key, 47) : 0) * Math.min(1, det.whole((7 / f.radius), 2))),
      light = sectorLight(e, f.radius, f.speed, n, soft, 14, FEW, nitrogen), id = { ageKyr: age, speed: f.speed, radiusPc: f.radius, n };
    const pulsar = !ia && mass < 25, away = times(unit(seed, key, 97), kick(key) * age * 1.0227e-3), dead = (at: V3) => centre.map((x, i) => x + at[i]! * pc) as V3;
    // source: Cas A (~1.5) & N132D/G292 (~0.2) ejecta ratios
    const rich = 1.5 * det.exp(-Math.max(0, mass - 12) / 7) + 0.15;
    if (!ia && age <= 3) for (const l of [0, 1]) shells.push({ ...b, ...id, id: `c${key}.${l}`,
      key: key + 0x400000 * l, kind: ShellKind.EJECTA, radiusPc: Math.min(0.68 * f.radius, 4 * age) * (l ? 0.94 : 1),
      speed: 5000,
      // source: Cas A knot optical luminosity (~1e36 erg/s)
      ha: 0, o3: 0.5 * 8e35 / Math.max(0.3, age), s2: 0.5 * rich * 8e35 / Math.max(0.3, age), cover: 0.6, soft: 0.15, slope: 0.02 });
    if (pulsar && age < 12 && random(seed, key, 8) < 0.3) {
      // source: Crab Nebula at 1 kyr (5500 Lsun, ~2e36 erg/s lines)
      const r = pulsarRadius(age) * Math.min(1, 6 / age), q = 0.15 + 0.75 * det.pow(random(seed, key, 9), 1.5), fade = det.pow((1 + age / 0.7), -2.5) / det.pow((1 + 0.97 / 0.7), -2.5);
      const pushed = times(e.slope!.dir, -0.25 * r * Math.min(1, Math.max(0, age - 4) / 4)), at = dead(away.map((x, i) => x + pushed[i]!) as V3);
      for (const [l, w] of [[0, 0.6], [1, 0.4]] as const) shells.push({ ...b, ...id, centre: at, id: `p${key}.${l}`,
        key: key + 0x400000 * l, kind: ShellKind.THREADS, radiusPc: r * (l ? 0.8 : 1), speed: 1500,
        ha: w * 1e36 * fade, o3: w * 3.0e36 * fade, n2: w * 1.6e36 * fade, s2: w * 1.8e36 * fade, synchrotron: l ? 0 : 5.5e-3 * fade, cover: 1, soft: 0, slope: 0, stretch: q });
    }
    if (pulsar && age > 15 && det.hypot(...away) > 0.68 * f.radius && random(seed, key, 98) < 0.2) {
      const way = times(away, 1 / det.hypot(...away));
      shells.push({
        ...b, ...id, centre: dead(away), axis: way, id: `k${key}`, key: key + 0x800000,
        kind: ShellKind.BOW, radiusPc: 0.05 + 0.15 * random(seed, key, 99), speed: 400, ha: 3e31, cover: 1, soft: 0.2,
        slope: 0.03
      });
    }
    if (light.ha < 2e33) return { radius: f.radius, shells, seen: 'hidden' };
    if (light.share < 0.01) {
      const cover = Math.min(0.9, Math.max(0.05, 0.25 * det.pow((n / 0.2), 0.5) * det.exp(0.6 * normal(seed, key, 6))));
      shells.push({ ...b, ...id, id: `b${key}`, kind: ShellKind.BALMER, ha: light.ha, cover, soft: 0.45 * soft, slope: 0.7 * b.slope });
      return { radius: f.radius, shells, seen: 'faint' };
    }
    shells.push({ ...b, ...id, id: `s${key}`, kind: ShellKind.OLD, ha: light.ha, o3: light.o3, n2: light.n2, s2: light.s2, nitrogen, cover: light.share, soft });
    return { radius: f.radius, shells, seen: light.share > 0.3 ? 'optical' : 'faint' };
  };

  const blow = (key: number, at: V3, blown: { at: V3; radius: number }[] = []): Shell[] => {
    const shells: Shell[] = [], b = base(key, at);
    // source: ESTIMATE, WR ring radii 1.5-12 pc & 5% ionising capture
    const L = (l: number) => random(seed, key, l), n = around(at), u = L(7), ha = logn(key, 12, 7e35, 0.6), kind = u < 0.29 ? 0 : u < 0.68 ? 1 : 2, soft = [0.3, 0.95, 0.65][kind]!;
    const e = b.around, way = unit(seed, key, 14);
    e.grain = 0.6 + 1.1 * L(46);
    // source: NGC 6888 & solar [N II]/H-alpha (0.35-2.5)
    const bowO3 = 1.2 * det.whole(L(33), 2), n2Over = 0.35 + 2.1 * det.pow(L(34), 1.6), s2Over = 0.06 + 0.3 * L(38);
    if (L(13) < 0.08) {
      const bow = { ...b, kind: ShellKind.BOW, axis: way, ageKyr: 100, speed: 60, n, soft: 0.3, slope: 0.03 }, r = 2.2 * 0.2 * det.pow(7.5, L(6));
      e.slope = { dir: unit(seed, key, 36), perPc: logn(key, 16, 0.25, 0.7) / r };
      shells.push({ ...bow, id: `w${key}`, radiusPc: r, ha: 0.1 * ha, o3: 0.1 * bowO3 * ha, n2: 0.1 * (0.25 + 0.3 * L(34)) * ha, s2: 0.02 * ha, cover: 1 });
      return shells;
    }
    const R = Math.min(12, Math.max(1.5, logn(key, 6, 5.5, 0.4)));
    if (blown.some(o => det.hypot(...at.map((x, i) => x - o.at[i]!)) / pc < 0.8 * (o.radius + R))) return shells;
    blown.push({ at, radius: R });
    e.slope = { dir: way, perPc: logn(key, 16, 0.55, 0.7) / R };
    if (L(18) < 0.2) { const r = R * (0.6 + 1.2 * L(19)); e.cloud = { at: times(unit(seed, key, 20), r + R * (0.5 + 0.4 * L(26))), radius: r, ln: 1.5 + 2 * L(27) }; }
    const stretch = L(28) < 0.25 ? 0.4 + 0.5 * L(8) : 0.25 * L(8);
    const shell = { ...b, ageKyr: 30, speed: 80, n, stretch, soft }, o = det.pow(L(29), 1.5);
    shells.push({
      ...shell, id: `w${key}`, kind: ShellKind.WIND, radiusPc: R, ha: 1.1 * ha,
      o3: (0.1 + 0.6 * o + 0.4 * o * HA_PER_HB) * ha, n2: n2Over * ha, s2: s2Over * ha,
      cover: [0.95, 0.35 + 0.2 * L(31), 0.65][kind]!, slope: 0.03 + 0.05 * L(32)
    });
    return shells;
  };
  return { explode, blow };
}
