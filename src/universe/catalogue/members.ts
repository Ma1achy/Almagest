// Who belongs to a halo, and where they are, at any time.
//
// A halo that stands alone today is one central galaxy and everything that ever fell
// into it. What falls in, and when, is the census's own list for that halo (merger
// rates of Fakhouri, Ma & Boylan-Kolchin 2010, sinking times of Boylan-Kolchin, Ma &
// Quataert 2008): the same list its record is grown from. So the companion that a
// record says is about to merge is a galaxy one can fly to, and it goes out in the
// moment the record gains its stars. Before it falls in, it is a galaxy of its own on
// the shell of early matter that comes in at that moment. Nothing appears or vanishes
// but by merging.
import { child, uniform, type Name } from '../census/chance';
import { ageAt as censusAge, expansion, HUBBLE_GYR, redshiftAt } from '../census/cosmos';
import { arrivalAt, arrivals, type Arrival, type Path } from '../census/galaxy';
import { pathOf } from '../census/population';
import type { Vec3 } from '../interface';
import { growth, radiusOf } from '../time/cosmology';
import { cos, exp, log, sin } from '../det';

export const T_NOW = censusAge(0);
/** A moment, with what all galaxies then share. */
export interface Moment { z: number; t: number; a: number; D: number }
export const momentAt = (z: number): Moment => ({ z, t: censusAge(z), a: 1 / (1 + z), D: growth(z) });

export interface Member {
  name: Name; path: Path; /** Path in the family: slots of arrivals. */ slots: number[];
  /** Arrival, when it is not the central galaxy. */ from?: Arrival; /** Halo it falls into: its path. */ into?: Path;
  /** Place from the central galaxy of the family, comoving Mpc. */ at: Vec3;
}
/** An even draw of a direction, from two lanes. */
export function direction(n: Name, lane: number): Vec3 {
  const c = 2 * uniform(n, lane) - 1, s = Math.sqrt(1 - c * c), p = 6.283185307179586 * uniform(n, lane + 1);
  return [s * cos(p), s * sin(p), c];
}
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Radius that holds 200 times the mean density, comoving Mpc: 1 / 200^(1/3) of the ball of early matter. */
export const edgeOf = (mass: number) => radiusOf(mass) / 5.848;
/** Place of an arrival from the centre of its host, comoving Mpc. Continuous through its falling in. */
export function orbit(a: Arrival, host: Path, m: Moment): Vec3 {
  // masses here are those of the halo counts, inside 200 times the mean density
  const e1 = direction(a.name, 84), mass = host.mass(a.z), last = edgeOf(mass), edge = last / (1 + a.z);    // comoving, proper Mpc
  if (m.t <= a.t) {
    // matter on the shell that holds the host's mass: straight in as growth goes on
    const shell = radiusOf(mass * (1 + a.ratio)), s = shell + (last - shell) * m.D / growth(a.z);
    return [e1[0] * s, e1[1] * s, e1[2] * s];
  }
  // a turning ellipse that shrinks as it sinks; a.turn is how round it is. Sinking and shape are set so that
    // satellites of groups and clusters lie as in an NFW halo (tested), not followed as orbits
  let ax = cross(e1, direction(a.name, 86));
  const l = Math.hypot(...ax) || 1; ax = ax.map(v => v / l) as Vec3;
  const e2 = cross(ax, e1), since = m.t - a.t, life = a.merges - a.t, left = Math.max(0, 1 - since / life);
  // once round at the edge of a halo takes 2 pi / (10 H); most of the way is spent further in
  const period = 0.8 * 0.1 * 6.283185307179586 * HUBBLE_GYR / expansion(a.z);
  // inner orbits are quicker: the phase runs ahead as the orbit shrinks
  const phase = 6.283185307179586 * (since / period) * (1 + 0.8 * since / life), size = edge * exp(0.75 * log(Math.max(1e-9, left))) / m.a;
  const turn = 0.35 * phase, c = cos(phase), s = a.turn * a.turn * sin(phase), ct = cos(turn), st = sin(turn), u = size * (c * ct - s * st), v = size * (c * st + s * ct);
  return [e1[0] * u + e2[0] * v, e1[1] * u + e2[1] * v, e1[2] * u + e2[2] * v];
}

/** Bins of 0.4 dex the census knows. */
const BINS = 15;
const binsFor = (top: number, least: number) => Math.max(1, Math.min(BINS, Math.ceil(2.5 * Math.log10(top / least)) + 1));

/** The family of one halo at a moment: the central galaxy first, then all that fall in by now and have not merged, down to
 *  a halo mass of `least` (each at the time it fell in), or a fair share `keep` of them with all that is theirs.
 *  Leaving more out changes none of the others. */
export function family(name: Name, path: Path, m: Moment, least: number, keep = 1): Member[] {
  const out: Member[] = [{ name, path, slots: [], at: [0, 0, 0] }], top = path.mass(0);
  if (top * 0.999 < least) return out;
  for (const a of arrivals(name, path, T_NOW, { bins: binsFor(top, least), least, keep })) {
    if (a.merges <= m.t) continue;
    const own = pathOf(a.name, a.halo, a.z, path.causes), at = orbit(a, path, m);
    out.push({ name: a.name, path: own, slots: [a.slot], from: a, into: path, at });
    // what fell into it before it fell in itself comes along
    if (a.halo > 3 * least) for (const b of arrivals(a.name, own, a.t, { bins: binsFor(a.halo, least), least })) {
      if (b.merges <= m.t) continue;
      const w = orbit(b, own, m);
      out.push({ name: b.name, path: pathOf(b.name, b.halo, b.z, path.causes), slots: [a.slot, b.slot], from: b, into: own, at: [at[0] + w[0], at[1] + w[1], at[2] + w[2]] });
    }
  }
  return out;
}
/** One member by its slots, whether or not it still lives. */
export function memberAt(name: Name, path: Path, slots: readonly number[], m: Moment, follow = false): Member | null {
  let at: Vec3 = [0, 0, 0], n = name, p = path, from: Arrival | undefined, into: Path | undefined, until = T_NOW;
  const reached: number[] = [];
  for (const s of slots) {
    const a: Arrival | undefined = arrivalAt(n, p, s);
    if (!a || a.t >= until) return null;
    if (a.merges <= m.t) {
      if (follow) break;
      throw new RangeError('It has merged by then');
    }
    reached.push(s);
    const w = orbit(a, p, m);
    at = [at[0] + w[0], at[1] + w[1], at[2] + w[2]]; from = a; into = p; until = a.t; n = a.name; p = pathOf(a.name, a.halo, a.z, path.causes);
  }
  return { name: n, path: p, slots: reached, from, into, at };
}
export { child, exp, log, redshiftAt };
