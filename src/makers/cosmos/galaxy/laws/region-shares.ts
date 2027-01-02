import type { Complex, Member, Region } from '../physics/nebular/census';
import { atOnce } from '../slices';
import { joinRegions, type RegionShare, type Regions } from './nebulae';

type Places<T> = { readonly [K in keyof T]-?: T[K] extends number ? 1 : T[K] extends readonly number[] ? 3 : never };

const COMPLEX: Places<Complex> = { slot: 1, generation: 1, msun: 1, ageMyr: 1, rank: 1, r: 1, phi: 1, zPc: 1, at: 3, moved: 3, wanderPc: 1, cloudMsun: 1, cloudPc: 1, cloudN: 1, discN: 1, top: 1, logZ: 1, ridge: 1, surge: 1 };
const REGION: Places<Omit<Region, 'members'>> = { complex: 1, at: 3, radiusPc: 1, q: 1, held: 1, ageMyr: 1, msun: 1, clusters: 1, star: 1, n: 1 };
const MEMBER: Places<Member> = { k: 1, star: 1, rank: 1, msun: 1, ageMyr: 1, at: 3 };

// source: MEASURED on the built page (2 January 2027, f125c94), the shares of one galaxy held the worker of the pictures for 288 to 397 ms: 61,240 records to read in, to join and to write out again for the next hand. As numbers in a row they pass through it untouched, and the hand that reads them joins them
export interface PackedShare { readonly complexes: Float64Array; readonly regions: Float64Array; readonly members: Float64Array; readonly held: Uint32Array; readonly photons: Float64Array; readonly ratePerS: number }
export type YoungShares = readonly (readonly (PackedShare | null)[])[];

function rowsOf<T extends object>(all: readonly T[], places: Places<T>): Float64Array {
  const names = Object.keys(places) as (keyof T)[], stride = names.reduce((sum, name) => sum + places[name], 0), out = new Float64Array(stride * all.length);
  let at = 0;
  for (const one of all) for (const name of names) {
    const value = one[name] as number | readonly number[];
    if (typeof value === 'number') out[at++] = value; else { out.set(value, at); at += 3; }
  }
  return out;
}

function recordsOf<T extends object>(rows: Float64Array, places: Places<T>): T[] {
  const names = Object.keys(places) as (keyof T)[], out: T[] = [];
  for (let at = 0; at < rows.length;) {
    const one: Partial<Record<keyof T, unknown>> = {};
    for (const name of names) if (places[name] === 1) one[name] = rows[at++]!; else { one[name] = [rows[at]!, rows[at + 1]!, rows[at + 2]!]; at += 3; }
    out.push(one as T);
  }
  return out;
}

export function packedShare({ complexes, regions, photons, ratePerS }: RegionShare): PackedShare {
  return { complexes: rowsOf(complexes, COMPLEX), regions: rowsOf<Omit<Region, 'members'>>(regions, REGION), members: rowsOf(regions.flatMap(({ members }) => members), MEMBER),
    held: Uint32Array.from(regions, ({ members }) => members.length), photons: Float64Array.from(photons.flat()), ratePerS };
}

export function shareOf({ complexes, regions, members, held, photons, ratePerS }: PackedShare): RegionShare {
  const all = recordsOf<Member>(members, MEMBER);
  let from = 0;
  return { complexes: recordsOf<Complex>(complexes, COMPLEX), ratePerS,
    regions: recordsOf<Omit<Region, 'members'>>(regions, REGION).map((region, i) => ({ ...region, members: all.slice(from, from += held[i]!) })),
    photons: Array.from({ length: photons.length / 2 }, (_, i) => [photons[2 * i]!, photons[2 * i + 1]!] as const) };
}

export function* joinedSteps(shares: YoungShares): Generator<void, readonly (Regions | null)[]> {
  const out: (Regions | null)[] = [];
  for (const [i, first] of shares[0]!.entries()) {
    if (!first) { out.push(null); continue; }
    const all: RegionShare[] = [];
    for (const share of shares) { all.push(shareOf(share[i]!)); yield; }
    out.push(joinRegions(all));
    yield;
  }
  return out;
}
export const joinedShares = (shares: YoungShares) => atOnce(joinedSteps(shares));
