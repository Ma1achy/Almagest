import { failed, succeeded, type Result } from '../../core/result';
// A halo that stands alone today is one central galaxy and everything that ever fell
// into it. What falls in, and when, is the census's own list for that halo (merger
// rates of Fakhouri, Ma & Boylan-Kolchin 2010, sinking times of Boylan-Kolchin, Ma &
// Quataert 2008): the same list its record is grown from. So the companion that a
// record says is about to merge is a galaxy one can fly to, and it goes out in the
// moment the record gains its stars. Before it falls in, it is a galaxy of its own on
// the shell of early matter that comes in at that moment. Nothing appears or vanishes
// but by merging.
import { child, uniform, type Name } from '../census/chance';
import { defaultCosmology } from '../../core/physics/cosmology';
import { arrivalAt, arrivals, type Arrival, type Path } from '../census/galaxy';
import { pathOf } from '../census/population';
import type { Vec3 } from '../interface';
import { exp, hypot, log, log10, turn } from '../../core/math/det';

const cosmos = defaultCosmology();

export const T_NOW = cosmos.ageGyr(0);
export interface Moment { z: number; t: number; a: number; D: number }
export const momentAt = (z: number, law = cosmos): Moment => ({ z, t: law.ageGyr(z), a: 1 / (1 + z), D: law.growth(z) });

export interface Member {
  name: Name; path: Path;   slots: number[];
    from?: Arrival;   into?: Path;
  /** Place from the central galaxy of the family, comoving Mpc. */ at: Vec3;
}
export function direction(n: Name, lane: number): Vec3 {
  const c = 2 * uniform(n, lane) - 1, s = Math.sqrt(1 - c * c), p = turn(uniform(n, lane + 1));
  return [s * p.c, s * p.s, c];
}
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Radius that holds 200 times the mean density, comoving Mpc: 1 / 200^(1/3) of the ball of early matter. */
export const edgeOf = (mass: number, law = cosmos) => law.r200MeanMpc(mass);
/** Place of an arrival from the centre of its host, comoving Mpc. Continuous through its falling in. */
export function orbit(a: Arrival, host: Path, m: Moment, law = cosmos): Vec3 {
  const e1 = direction(a.name, 84), mass = host.mass(a.z), lastComovingMpc = edgeOf(mass, law), edgeProperMpc = lastComovingMpc / (1 + a.z);
  if (m.t <= a.t) {
    const shell = law.radiusMpc(mass * (1 + a.ratio)), s = shell + (lastComovingMpc - shell) * m.D / law.growth(a.z);
    return [e1[0] * s, e1[1] * s, e1[2] * s];
  }
  let ax = cross(e1, direction(a.name, 86));
  const l = hypot(...ax) || 1; ax = ax.map(v => v / l) as Vec3;
  const e2 = cross(ax, e1), since = m.t - a.t, life = a.merges - a.t, left = Math.max(0, 1 - since / life);
  const period = 0.8 * 0.1 * 6.283185307179586 * law.hubbleGyr / law.expansion(a.z);
  const phase = (since / period) * (1 + 0.8 * since / life), size = edgeProperMpc * exp(0.75 * log(Math.max(1e-9, left))) / m.a;
  const { c, s } = turn(phase), axis = turn(0.35 * phase), minor = a.turn * a.turn * s;
  const u = size * (c * axis.c - minor * axis.s), v = size * (c * axis.s + minor * axis.c);
  return [e1[0] * u + e2[0] * v, e1[1] * u + e2[1] * v, e1[2] * u + e2[2] * v];
}

const BINS = 15;
const binsFor = (top: number, least: number) => Math.max(1, Math.min(BINS, Math.ceil(2.5 * log10(top / least)) + 1));

export function family(name: Name, path: Path, m: Moment, least: number, keep = 1, law = cosmos): Member[] {
  const out: Member[] = [{ name, path, slots: [], at: [0, 0, 0] }], top = path.mass(0);
  if (top * 0.999 < least) return out;
  for (const a of arrivals(name, path, law.ageGyr(0), { bins: binsFor(top, least), least, keep })) {
    if (a.merges <= m.t) continue;
    const own = pathOf(a.name, a.halo, a.z, path.causes), at = orbit(a, path, m, law);
    out.push({ name: a.name, path: own, slots: [a.slot], from: a, into: path, at });
    if (a.halo > 3 * least) for (const b of arrivals(a.name, own, a.t, { bins: binsFor(a.halo, least), least })) {
      if (b.merges <= m.t) continue;
      const w = orbit(b, own, m, law);
      out.push({ name: b.name, path: pathOf(b.name, b.halo, b.z, path.causes), slots: [a.slot, b.slot], from: b, into: own, at: [at[0] + w[0], at[1] + w[1], at[2] + w[2]] });
    }
  }
  return out;
}
export function memberAt(name: Name, path: Path, slots: readonly number[], m: Moment, follow = false, law = cosmos): Result<Member, { kind: 'member' | 'merged'; slot: number; message: string }> {
  let at: Vec3 = [0, 0, 0], n = name, p = path, from: Arrival | undefined, into: Path | undefined, until = law.ageGyr(0);
  const reached: number[] = [];
  for (const s of slots) {
    const a: Arrival | undefined = arrivalAt(n, p, s);
    if (!a || a.t >= until) return failed({ kind: 'member', slot: s, message: 'No such member' });
    if (a.merges <= m.t) {
      if (follow) break;
      return failed({ kind: 'merged', slot: s, message: 'It has merged by then' });
    }
    reached.push(s);
    const w = orbit(a, p, m, law);
    at = [at[0] + w[0], at[1] + w[1], at[2] + w[2]]; from = a; into = p; until = a.t; n = a.name; p = pathOf(a.name, a.halo, a.z, path.causes);
  }
  return succeeded({ name: n, path: p, slots: reached, from, into, at });
}
export { child, exp, log };
