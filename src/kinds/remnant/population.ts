import { sceneField, type SceneDust } from '../../makers/galaxy/physics/gas/birthplace';
import { random } from '../../makers/galaxy/physics/gas/clouds';
import type { AnalyticDiscGas } from '../../makers/galaxy/physics/gas/field';
import { params as gasParams } from '../../makers/galaxy/physics/data/params';
import { oh12 } from '../../makers/galaxy/physics/gas/light/metallicity';
import { blastRadius, CC_FROM, CC_PER_MSUN, CC_UNTIL, HA_PER_HB, HA_PER_PHOTON, IA_PER_CC, opticalUntil, OUTSIDE, pulsarRadius, WR_PER_SFR, WR_RINGS } from './laws';
import { carryFront, FEW, sectorLight, type Surroundings } from '../../makers/galaxy/physics/nebular/surroundings';
import type { ObRootDonor } from '../../makers/galaxy/subsystems/stars/star-clusters';
import type { SceneMean } from '../../makers/galaxy/physics/gas/scene';

type V3 = [number, number, number];
export const ShellKind = { OLD: 0, BALMER: 1, EJECTA: 2, THREADS: 3, WIND: 4, BOW: 5 } as const;
export interface Shell {
  id: string; kind: number;
  centre: V3;
  /** Mean radius, pc; age, kyr; mean speed, km/s; mean density met, H per cm^3. */
  radiusPc: number; ageKyr: number; speed: number; n: number;
  /** H-alpha, [O III] 5007, the [N II] pair, the [S II] pair with [O I], erg/s; smooth synchrotron light, 1e6 Lsun r. */
  ha: number; o3: number; n2: number; s2: number; synchrotron: number;
  nitrogen: number;
  cover: number; soft: number;
  slope: number; along: number;
  field: V3; axis: V3;
  stretch: number;
  key: number;
  around: Surroundings;
  object: number;
}
export interface RemnantPopulation {
  shells: Shell[];
  ccRate: number; iaRate: number; optical: number; hidden: number; windBubbles: number;
  photons: number;
}
export const SHELLS_MAX = 4096;
const WINDOW_KYR = 500;

const normal = (seed: number, i: number, l: number) =>
  Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, i, l)))) * Math.cos(2 * Math.PI * random(seed, i, l + 1));
const unit = (seed: number, i: number, l: number): V3 => {
  const z = 2 * random(seed, i, l) - 1, a = 2 * Math.PI * random(seed, i, l + 1), r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
};
const count = (x: number, u: number) => Math.floor(x) + (u < x - Math.floor(x) ? 1 : 0);

export function remnants(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], mean: SceneMean, onShare?: (share: number) => void): RemnantPopulation {
  const seed = (gas.frame.params.seed ^ 0x5e4a) >>> 0, pc = 1 / (1000 * gas.kpcPerUnit), shells: Shell[] = [];
  const field = sceneField(dust), out: RemnantPopulation = { shells, ccRate: 0, iaRate: 0, optical: 0, hidden: 0, windBubbles: 0, photons: 0 };
  // source: ESTIMATE, 0.3 smooth warm-gas fill
  const around = (p: V3) => Math.min(30, Math.max(0.03, mean(p) * (0.3 + 0.7 * field(p, 20 * pc))));
  const logn = (key: number, l: number, mid: number, sigma: number) => mid * Math.exp(sigma * Math.max(-2.2, Math.min(2.2, normal(seed, key, l))));
  const times = (v: V3, s: number) => v.map(x => x * s) as V3;
  const plain = (centre: V3): Surroundings => ({ layer: { z: centre[2] / pc, height: 120 }, grain: 1 });
  // source: ESTIMATE, secondary N/O scaling (~1.5 power)
  const nitrogenAt = (p: V3) => 10 ** (1.5 * Math.max(-0.5, Math.min(0.35, oh12(gas.tables.profiles, Math.hypot(p[0], p[1]) * gas.kpcPerUnit) - gasParams.solarOH)));
  const base = (key: number, centre: V3) => ({ centre, key, object: key, field: unit(seed, key, 40), axis: unit(seed, key, 42), stretch: 0, around: plain(centre),
    along: 0.18 + 0.5 * random(seed, key, 44), slope: 0.035 + 0.05 * random(seed, key, 45), synchrotron: 0, o3: 0, n2: 0, s2: 0, nitrogen: nitrogenAt(centre) });

  /** The causes of one remnant's shape; mass: the star's at birth (0: Type Ia). Shares and sources: docs/objects/variety.md. */
  const causes = (key: number, centre: V3, n: number, mass: number, size: number): Surroundings => {
    const u = (l: number) => random(seed, key, l), e = plain(centre), field = unit(seed, key, 40);
    e.grain = 0.7 + 0.7 * u(46);
    e.slope = { dir: unit(seed, key, 50), perPc: 1 / logn(key, 52, mass ? 35 : 60, 0.6) };
    if (u(54) < (mass ? 0.3 : 0.06)) {
      const radius = logn(key, 55, 12, 0.5), gap = Math.max(0.4 * size, 5) * 6 ** u(57);
      e.cloud = { at: times(unit(seed, key, 58), gap + radius), radius, ln: Math.min(6.5, Math.max(1.5, Math.log(logn(key, 60, 120, 0.7) / n))) };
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
    const keep = Math.min(1, (((mass ? 6 : 1.4) / Math.max(1e-3, 0.145 * n * size ** 3)) ** 0.25));
    e.lopsided = times(unit(seed, key, 78), keep * logn(key, 80, mass ? 0.55 : 0.18, 0.5));
    if (mass && u(82) < 0.08) e.jets = { axis: unit(seed, key, 83), ln: keep * (1.6 + 1.6 * u(85)) };
    return e;
  };
  /** Pulsar speed, km/s: two Maxwellians, 42 % slow (128) and the rest fast (298). */
  const kick = (key: number) => { const s = random(seed, key, 90) < 0.42 ? 128 : 298; return s * Math.hypot(normal(seed, key, 91), normal(seed, key, 93), normal(seed, key, 95)); };

  const hollow = (key: number, at: V3) => random(seed, key, 20) >= 1 / (1 + (1 / OUTSIDE - 1) * (0.4 / around(at)) ** 1.2);
  const ageOf = (key: number) => Math.max(0.15, WINDOW_KYR * random(seed, key, 1));
  /** older: the group's remnants still standing when this one goes off. Returns its own radius now, pc. */
  const explode = (key: number, centre: V3, mass: number, older: readonly { at: V3; radius: number }[] = []): number => {
    const ia = !mass, age = ageOf(key), n = around(centre);
    const E = Math.exp(Math.log(0.6) + 0.6 * Math.max(-1.5, Math.min(1.5, normal(seed, key, 2)))), M = ia ? 1.4 : mass > 30 ? 6 : Math.max(5, 0.75 * mass);
    if (age > 1.6 * opticalUntil(n, E)) return blastRadius(age, n, E, M);
    const b = base(key, centre), e = causes(key, centre, n, mass, blastRadius(age, n, E, M)), soft = 0.55 + 0.4 * random(seed, key, 11);
    const beside = older.map(o => ({ radius: o.radius, at: o.at.map((x, i) => (x - centre[i]!) / pc) as V3 })).sort((a, b) => Math.hypot(...a.at) - a.radius - Math.hypot(...b.at) + b.radius)[0];
    if (beside) e.neighbour = { at: beside.at, radius: Math.min(beside.radius, 0.85 * Math.hypot(...beside.at)) };
    b.around = e;
    const f = carryFront(e, age, n, E, M, FEW), 
      // source: ESTIMATE, massive-star N-enriched wind
      nitrogen = b.nitrogen * (1 + (mass > 12 ? 2.5 * random(seed, key, 47) : 0) * Math.min(1, (7 / f.radius) ** 2)),
      light = sectorLight(e, f.radius, f.speed, n, soft, 14, FEW, nitrogen), id = { ageKyr: age, speed: f.speed, radiusPc: f.radius, n };
    const pulsar = !ia && mass < 25, away = times(unit(seed, key, 97), kick(key) * age * 1.0227e-3), dead = (at: V3) => centre.map((x, i) => x + at[i]! * pc) as V3;
    // source: Cas A (~1.5) & N132D/G292 (~0.2) ejecta ratios
    const rich = 1.5 * Math.exp(-Math.max(0, mass - 12) / 7) + 0.15;
    if (!ia && age <= 3) for (const l of [0, 1]) shells.push({ ...b, ...id, id: `c${key}.${l}`, key: key + 0x400000 * l, kind: ShellKind.EJECTA, radiusPc: Math.min(0.68 * f.radius, 4 * age) * (l ? 0.94 : 1), speed: 5000,
      // source: Cas A knot optical luminosity (~1e36 erg/s)
      ha: 0, o3: 0.5 * 8e35 / Math.max(0.3, age), s2: 0.5 * rich * 8e35 / Math.max(0.3, age), cover: 0.6, soft: 0.15, slope: 0.02 });
    if (pulsar && age < 12 && random(seed, key, 8) < 0.3) {
      // source: Crab Nebula at 1 kyr (5500 Lsun, ~2e36 erg/s lines)
      const r = pulsarRadius(age) * Math.min(1, 6 / age), q = 0.15 + 0.75 * random(seed, key, 9) ** 1.5, fade = (1 + age / 0.7) ** -2.5 / (1 + 0.97 / 0.7) ** -2.5;
      const pushed = times(e.slope!.dir, -0.25 * r * Math.min(1, Math.max(0, age - 4) / 4)), at = dead(away.map((x, i) => x + pushed[i]!) as V3);
      for (const [l, w] of [[0, 0.6], [1, 0.4]] as const) shells.push({ ...b, ...id, centre: at, id: `p${key}.${l}`, key: key + 0x400000 * l, kind: ShellKind.THREADS, radiusPc: r * (l ? 0.8 : 1), speed: 1500,
        ha: w * 1e36 * fade, o3: w * 3.0e36 * fade, n2: w * 1.6e36 * fade, s2: w * 1.8e36 * fade, synchrotron: l ? 0 : 5.5e-3 * fade, cover: 1, soft: 0, slope: 0, stretch: q });
    }
    if (pulsar && age > 15 && Math.hypot(...away) > 0.68 * f.radius && random(seed, key, 98) < 0.2) {
      const way = times(away, 1 / Math.hypot(...away));
      shells.push({ ...b, ...id, centre: dead(away), axis: way, id: `k${key}`, key: key + 0x800000, kind: ShellKind.BOW, radiusPc: 0.05 + 0.15 * random(seed, key, 99), speed: 400, ha: 3e31, cover: 1, soft: 0.2, slope: 0.03 });
    }
    if (light.ha < 2e33) { out.hidden++; return f.radius; }
    if (light.share < 0.01) {
      const cover = Math.min(0.9, Math.max(0.05, 0.25 * (n / 0.2) ** 0.5 * Math.exp(0.6 * normal(seed, key, 6))));
      shells.push({ ...b, ...id, id: `b${key}`, kind: ShellKind.BALMER, ha: light.ha, cover, soft: 0.45 * soft, slope: 0.7 * b.slope });
      return f.radius;
    }
    shells.push({ ...b, ...id, id: `s${key}`, kind: ShellKind.OLD, ha: light.ha, o3: light.o3, n2: light.n2, s2: light.s2, nitrogen, cover: light.share, soft });
    if (light.share > 0.3) out.optical++;
    return f.radius;
  };

  const blown: { at: V3; radius: number }[] = [];
  let done = 0;
  for (const d of donors) {
    onShare?.(done++ / donors.length);
    const slot = 65537 * d.id.candidateIndex + 257 * (d.id.generation ?? 0);
    if (d.ageMyr >= CC_FROM && d.ageMyr < CC_UNTIL) {
      const ratePerKyr = CC_PER_MSUN * d.birthMsun / ((CC_UNTIL - CC_FROM) * 1e3);
      out.ccRate += 100e-3 * ratePerKyr;
      const wide = Math.hypot(40, 4.6 * d.ageMyr), high = Math.min(90, Math.hypot(20, 2.3 * d.ageMyr));
      const group: { key: number; at: V3; age: number }[] = [], standing: { at: V3; radius: number }[] = [];
      for (let k = 0, m = count(ratePerKyr * WINDOW_KYR, random(seed, slot, 0)); k < m; k++) {
        const key = 0x100000 + 97 * slot + k;
        const at = d.positionHr.map((x, a) => x + (a < 2 ? wide : high) * pc * normal(seed, key, 22 + 2 * a)) as V3;
        // source: ESTIMATE, cavity fraction anchored at 0.4 cm^-3
        if (hollow(key, at)) { out.hidden++; continue; }
        group.push({ key, age: ageOf(key), at });
      }
      for (const g of group.sort((a, b) => b.age - a.age)) {
        if (standing.some(o => Math.hypot(...g.at.map((x, i) => x - o.at[i]!)) / pc < o.radius)) { out.hidden++; continue; }
        standing.push({ at: g.at, radius: explode(g.key, g.at, 8 * (CC_UNTIL / d.ageMyr) ** 0.975 * (0.9 + 0.2 * random(seed, g.key, 21)), standing) });
      }
    }
    if (d.ageMyr >= 3 && d.ageMyr < 6) for (let k = 0, m = count(WR_PER_SFR * WR_RINGS * d.birthMsun / 3e6, random(seed, slot, 30)); k < m; k++) {
      const key = 0x8000000 + 97 * slot + k, at = d.positionHr.map((x, a) => x + 15 * pc * normal(seed, key, 22 + 2 * a)) as V3, b = base(key, at);
      // source: ESTIMATE, WR ring radii 1.5-12 pc & 5% ionising capture
      const L = (l: number) => random(seed, key, l), n = around(at), u = L(7), ha = logn(key, 12, 7e35, 0.6), kind = u < 0.29 ? 0 : u < 0.68 ? 1 : 2, soft = [0.3, 0.95, 0.65][kind]!;
      const e = b.around, way = unit(seed, key, 14);
      e.grain = 0.6 + 1.1 * L(46);
      // source: NGC 6888 & solar [N II]/H-alpha (0.35-2.5)
      const bowO3 = 1.2 * L(33) ** 2, n2Over = 0.35 + 2.1 * L(34) ** 1.6, s2Over = 0.06 + 0.3 * L(38);
      if (L(13) < 0.08) {
        const bow = { ...b, kind: ShellKind.BOW, axis: way, ageKyr: 100, speed: 60, n, soft: 0.3, slope: 0.03 }, r = 2.2 * 0.2 * 7.5 ** L(6);
        e.slope = { dir: unit(seed, key, 36), perPc: logn(key, 16, 0.25, 0.7) / r };
        shells.push({ ...bow, id: `w${key}`, radiusPc: r, ha: 0.1 * ha, o3: 0.1 * bowO3 * ha, n2: 0.1 * (0.25 + 0.3 * L(34)) * ha, s2: 0.02 * ha, cover: 1 });
        out.windBubbles++; continue;
      }
      const R = Math.min(12, Math.max(1.5, logn(key, 6, 5.5, 0.4)));
      if (blown.some(o => Math.hypot(...at.map((x, i) => x - o.at[i]!)) / pc < 0.8 * (o.radius + R))) continue;
      blown.push({ at, radius: R });
      e.slope = { dir: way, perPc: logn(key, 16, 0.55, 0.7) / R };
      if (L(18) < 0.2) { const r = R * (0.6 + 1.2 * L(19)); e.cloud = { at: times(unit(seed, key, 20), r + R * (0.5 + 0.4 * L(26))), radius: r, ln: 1.5 + 2 * L(27) }; }
      const stretch = L(28) < 0.25 ? 0.4 + 0.5 * L(8) : 0.25 * L(8);
      const shell = { ...b, ageKyr: 30, speed: 80, n, stretch, soft }, o = L(29) ** 1.5;
      shells.push({ ...shell, id: `w${key}`, kind: ShellKind.WIND, radiusPc: R, ha: 1.1 * ha, o3: (0.1 + 0.6 * o + 0.4 * o * HA_PER_HB) * ha, n2: n2Over * ha, s2: s2Over * ha, cover: [0.95, 0.35 + 0.2 * L(31), 0.65][kind]!, slope: 0.03 + 0.05 * L(32) });
      out.windBubbles++;
    }
  }
  for (const s of shells) if (s.id[0] === 'w') out.photons += s.ha / HA_PER_PHOTON;
  out.iaRate = IA_PER_CC * out.ccRate;
  const Rd = 2.9 / gas.kpcPerUnit;
  for (let k = 0, m = count(out.iaRate * 10 * WINDOW_KYR, random(seed, 0, 3)); k < m; k++) {
    const key = 0x4000000 + k, u = Math.max(1e-6, random(seed, key, 30) * random(seed, key, 31)), r = -Rd * Math.log(u), t = 2 * Math.PI * random(seed, key, 32);
    const h = random(seed, key, 33) < 0.5 ? 300 : 800, z = random(seed, key, 34) - 0.5;
    const at: V3 = [r * Math.cos(t), r * Math.sin(t), -h * pc * Math.sign(z) * Math.log(Math.max(1e-6, 1 - 2 * Math.abs(z)))];
    if (hollow(key, at)) { out.hidden++; continue; }
    explode(key, at, 0);
  }
  return out;
}
