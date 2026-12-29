import { succeeded, failed, type Result } from '../../core/result';
import * as det from '../../core/math/det';
import { cosmologyOfCauses } from './ladder';
import { child, uniform, type Name } from './chance';
import { arrivals, galaxy, growthSpeed, haloPath, type Arrival, type Galaxy, type Path } from './galaxy';

export const pathOf = (n: Name, m: number, z: number, causes?: Path['causes']): Path => haloPath(m, z, growthSpeed(n), causes);

export const companions = (host: Name, path: Path, tGyr: number, least: number, keep = 1, untilGyr = tGyr): Arrival[] =>
  arrivals(host, path, Math.min(tGyr, untilGyr), { bins: 15, least, keep }).filter(a => a.merges > tGyr);
export function companion(a: Arrival, path: Path, tGyr: number): Galaxy {
  const now = path.mass(cosmologyOfCauses(path.causes).redshiftAtAgeGyr(tGyr));
  return galaxy({ name: a.name, path: pathOf(a.name, a.halo, a.z, path.causes), t: tGyr, infall: a.t, host: now });
}
export const satellites = (host: Name, path: Path, tGyr: number, least: number, keep = 1): Galaxy[] =>
  companions(host, path, tGyr, least, keep).map(a => companion(a, path, tGyr));

export interface Weighed { galaxy: Galaxy; /** Galaxies like this per comoving Mpc^3. */ weight: number }
export function sampleSpace(z: number, hosts: number, seed = 1, low = 9.5, high = 15.2, withSatellites = true, causes?: Path['causes']): Weighed[] {
  const cosmos = cosmologyOfCauses(causes), out: Weighed[] = [], t = cosmos.ageGyr(z), d = (high - low) / hosts;
  for (let i = 0; i < hosts; i++) {
    const n = child({ hi: seed >>> 0, lo: i }, 1), logM = low + (i + uniform(n, 41)) * d, w = cosmos.haloesPerDexMpc3(logM, z) * d;
    if (w < 1e-14) continue;
    const m = det.pow10(logM), path = pathOf(n, m, z, causes);
    out.push({ galaxy: galaxy({ name: n, path, t }), weight: w });
    if (!withSatellites || logM < low + 0.4) continue;
    const expected = 0.1 * det.pow(m / det.pow10(low), 0.95), keep = Math.min(1, 10 / expected);
    for (const g of satellites(n, path, t, det.pow10(low), keep)) out.push({ galaxy: g, weight: w / keep });
  }
  return out;
}

export interface Wish {
    back?: number; logStars?: [number, number]; kinds?: Galaxy['kind'][];
    logHost?: [number, number];
    causes?: Path['causes'];
}
const fits = (g: Galaxy, w: Wish) => {
  const m = det.log10(g.stars), h = det.log10(g.host);
  return (!w.logStars || (m >= w.logStars[0] && m <= w.logStars[1])) && (!w.kinds || w.kinds.includes(g.kind)) && (!w.logHost || (h >= w.logHost[0] && h <= w.logHost[1]));
};
export function interest(g: Galaxy) {
  const m = det.log10(g.stars);
  return Math.min(1, det.pow10(0.75 * (Math.min(m, 10.8) - 10.8))) * (0.25 + 0.5 * Math.min(1, g.arms) * g.armStrength + 0.35 * g.bar + 0.3 * g.ring + 0.8 * g.disturbed + 0.4 * g.clumpy + 0.25 * Math.min(1, (g.hi + g.h2) / g.stars));
}
export type DrawFault = { kind: 'no-galaxy'; seed: number; wish: Wish; message: string };
function pick(seed: number, wish: Wish, weight: (g: Galaxy) => number): Result<Galaxy, DrawFault> {
  const cosmos = cosmologyOfCauses(wish.causes), z = wish.back ? cosmos.redshiftAtAgeGyr(cosmos.ageGyr(0) - wish.back) : 0, low = wish.logHost && wish.logHost[0] > 12 ? 10.3 : 10;
  for (let round = 0; round < 12; round++) {
    const all = sampleSpace(z, 240, (seed ^ Math.imul(round, 0x9e3779b1)) >>> 0, low, undefined, undefined, wish.causes).filter(x => fits(x.galaxy, wish));
    let total = 0;
    for (const x of all) total += x.weight * weight(x.galaxy);
    if (!(total > 0)) continue;
    let u = uniform({ hi: seed >>> 0, lo: round }, 42) * total;
    for (const x of all) if ((u -= x.weight * weight(x.galaxy)) <= 0) return succeeded(x.galaxy);
    return succeeded(all[all.length - 1]!.galaxy);
  }
  return failed({ kind: 'no-galaxy', seed, wish, message: 'No such galaxy at that age' });
}
export const trueDraw = (seed: number, wish: Wish = {}) => pick(seed, { logStars: [8, 13], ...wish }, () => 1);
export const showcase = (seed: number, wish: Wish = {}) => pick(seed, { logStars: [8, 13], ...wish }, interest);
