// Who lives where: haloes by number, their galaxies and satellites, and two
// ways to ask. `trueDraw` follows nature; `showcase` follows a stated weight.
import * as det from '../det';
import { ageAt, haloDensity, redshiftAt } from './cosmos';
import { child, uniform, type Name } from './chance';
import { arrivals, galaxy, growthSpeed, haloPath, type Galaxy, type Path } from './galaxy';

/** Halo of a name at mass m and redshift z, with its own speed of growth. */
export const pathOf = (n: Name, m: number, z: number, causes?: Path['causes']): Path => haloPath(m, z, growthSpeed(n), causes);

/** The satellites still orbiting in a halo at time t (Gyr), above a halo mass at infall. */
export function satellites(host: Name, path: Path, t: number, least: number, keep = 1): Galaxy[] {
  const now = path.mass(redshiftAt(t));
  return arrivals(host, path, t, { bins: 15, least, keep, alive: true })
    .map(a => galaxy({ name: a.name, path: pathOf(a.name, a.halo, a.z, path.causes), t, infall: a.t, host: now }));
}

export interface Weighed { galaxy: Galaxy; /** Galaxies like this per comoving Mpc^3. */ weight: number }
/** A fair sample of space at redshift z: equal numbers of host haloes per dex, each with its true number density. */
export function sampleSpace(z: number, hosts: number, seed = 1, low = 9.5, high = 15.2, withSatellites = true): Weighed[] {
  const out: Weighed[] = [], t = ageAt(z), d = (high - low) / hosts;
  for (let i = 0; i < hosts; i++) {
    const n = child({ hi: seed >>> 0, lo: i }, 1), logM = low + (i + uniform(n, 41)) * d, w = haloDensity(logM, z) * d;
    if (w < 1e-14) continue;
    const m = det.pow(10, logM), path = pathOf(n, m, z);
    out.push({ galaxy: galaxy({ name: n, path, t }), weight: w });
    if (!withSatellites || logM < low + 0.4) continue;
    // about ten satellites per host stand for all of them
    const expected = 0.1 * det.pow(m / det.pow(10, low), 0.95), keep = Math.min(1, 10 / expected);
    for (const g of satellites(n, path, t, det.pow(10, low), keep)) out.push({ galaxy: g, weight: w / keep });
  }
  return out;
}

/** What a user may fix; everything else follows with its real spread. */
export interface Wish {
  /** Billion years back. */ back?: number; logStars?: [number, number]; kinds?: Galaxy['kind'][];
  /** Mass of the halo it lives in, log10: 11 alone, 13 group, 14.5 cluster. */ logHost?: [number, number];
}
const fits = (g: Galaxy, w: Wish) => {
  const m = det.log10(g.stars), h = det.log10(g.host);
  return (!w.logStars || (m >= w.logStars[0] && m <= w.logStars[1])) && (!w.kinds || w.kinds.includes(g.kind)) && (!w.logHost || (h >= w.logHost[0] && h <= w.logHost[1]));
};
/** Showcase weight: rarer and richer galaxies more often. Never changes a galaxy, only which one is picked. */
export function interest(g: Galaxy) {
  const m = det.log10(g.stars);
  return Math.min(1, det.pow(10, 0.75 * (Math.min(m, 10.8) - 10.8))) * (0.25 + 0.5 * Math.min(1, g.arms) * g.armStrength + 0.35 * g.bar + 0.3 * g.ring + 0.8 * g.disturbed + 0.4 * g.clumpy + 0.25 * Math.min(1, (g.hi + g.h2) / g.stars));
}
function pick(seed: number, wish: Wish, weight: (g: Galaxy) => number): Galaxy {
  const z = wish.back ? redshiftAt(ageAt(0) - wish.back) : 0, low = wish.logHost && wish.logHost[0] > 12 ? 10.3 : 10;
  for (let round = 0; round < 12; round++) {
    const all = sampleSpace(z, 240, (seed ^ Math.imul(round, 0x9e3779b1)) >>> 0, low).filter(x => fits(x.galaxy, wish));
    let total = 0;
    for (const x of all) total += x.weight * weight(x.galaxy);
    if (!(total > 0)) continue;
    let u = uniform({ hi: seed >>> 0, lo: round }, 42) * total;
    for (const x of all) if ((u -= x.weight * weight(x.galaxy)) <= 0) return x.galaxy;
    return all[all.length - 1]!.galaxy;
  }
  throw new RangeError('No such galaxy at that age');
}
export const trueDraw = (seed: number, wish: Wish = {}) => pick(seed, { logStars: [8, 13], ...wish }, () => 1);
export const showcase = (seed: number, wish: Wish = {}) => pick(seed, { logStars: [8, 13], ...wish }, interest);
