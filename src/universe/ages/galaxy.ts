import { failed, succeeded, type Result } from '../../core/result';
import type { Sky } from '../catalogue';
import type { Name } from '../census/chance';
import { FURTHEST_GYR, redshiftAt } from '../census/cosmos';
import { arrivals, type Arrival, type Path } from '../census/galaxy';
import type { Moment } from '../time/clock';
import { NONE, type Common } from '../common';
import { ageAt, zAtAge, zOfEta } from '../time/cosmology';
import type { Address, GalaxyRecord } from '../interface';
import { memberAt, momentAt, T_NOW } from '../catalogue/members';
import { nowAt, type TimeLimitFault } from '../time/now';
import { cosmicGyrAt } from './cosmic-time';

// source: gas cools into a halo from 10^8 Suns on, as in census/galaxy.ts; every halo that falls in did so before today, after this redshift.
const COOLS_SUNS = 1e8, BEFORE_ALL = momentAt(60);
export type GalaxyAgeFault = TimeLimitFault | { readonly kind: 'address-not-found'; readonly address: Address; readonly why: string };
export interface Kin { readonly address: Address; readonly name: Name; readonly path: Path; readonly from?: Arrival }
export interface GalaxyAgeState { readonly cosmicGyr: number; readonly bornGyr: number; readonly joinsGyr: number | null; readonly joined: Address | null; readonly record: GalaxyRecord | null }

export function kinOf(sky: Sky, address: Address): Result<Kin, GalaxyAgeFault> {
  const root = sky.kinAt(address);
  if (!root.ok) return failed({ kind: 'address-not-found', address, why: root.error.message });
  const member = memberAt(root.value.name, root.value.path, address.path.slice(1), BEFORE_ALL);
  if (!member.ok) return failed({ kind: 'address-not-found', address, why: member.error.message });
  const own = member.value;
  return succeeded({ address, name: own.name, path: own.path, ...own.from && { from: own.from } });
}
// source: census/cosmos.ts leaves out radiation, so its years run ahead of those of cosmology.ts; a redshift is the same in both.
export const clockGyrOf = (censusGyr: number) => ageAt(redshiftAt(censusGyr));
export const joiningIn = ({ name, path, from }: Kin): Arrival[] => arrivals(name, path, from?.t ?? T_NOW, { bins: 15 }).filter(a => a.merges <= Math.min(FURTHEST_GYR, from?.merges ?? Infinity));

function bornGyrOf(path: Path): number {
  let lo = 0, hi = ageAt(0);
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (path.mass(zAtAge(mid)) >= COOLS_SUNS) hi = mid; else lo = mid; }
  return hi;
}

export function galaxyAtMoment(sky: Sky, address: Address, moment: Moment, how: Common = NONE): Result<GalaxyAgeState, GalaxyAgeFault> {
  const now = nowAt(how, moment);
  if (!now.ok) return now;
  const hosts: Kin[] = [];
  for (let n = 1; n <= address.path.length; n++) {
    const kin = kinOf(sky, { ...address, path: address.path.slice(0, n) });
    if (!kin.ok) return kin;
    hosts.push(kin.value);
  }
  const cosmicGyr = cosmicGyrAt(moment, how), shownGyr = momentAt(zOfEta(now.value.eta)).t, own = hosts.at(-1)!, bornGyr = bornGyrOf(own.path), ended = hosts.findIndex(k => k.from && k.from.merges <= shownGyr);
  const record = cosmicGyr < bornGyr || ended >= 0 ? null : sky.recordNow(address, now.value.eta);
  if (record && !record.ok) return failed({ kind: 'address-not-found', address, why: record.error.message });
  return succeeded({ cosmicGyr, bornGyr, joinsGyr: hosts.reduce<number | null>((least, { from }) => from && from.merges < (least ?? FURTHEST_GYR) ? from.merges : least, null), joined: ended >= 0 ? hosts[ended - 1]!.address : null, record: record?.value ?? null });
}
