import { childOf, draw } from '../../../core/random/chain';
import { exp } from '../../../core/math/det';
import type { Role } from '../../../makers/built/settlements/people/dweller-face';
import type { TownEconomy } from '../../../makers/built/goods/shape';
import { sharedOut } from '../goods/towns';
import { HOURS_PER_WORKER_DAY } from '../goods/works';

export interface Folk { readonly growthPerYear: number; readonly generationYears: number; readonly householdSize: number }
export interface Census {
  readonly heads: number;
  readonly seed: number;
  readonly households: number;
  readonly ageAt: (position: number) => number;
  readonly working: readonly [from: number, to: number];
  readonly roles: readonly (readonly [Role, number, string | null])[];
}

const OLDEST = 120;
// source: OURS, few pass 100 years at a generation of 25, ages by the growth of the people and a Weibull fall at 82
const agePyramid = ({ growthPerYear, generationYears }: Folk): readonly number[] => {
  const scale = generationYears / 25, shares: number[] = [0];
  for (let age = 0; age < OLDEST; age++) {
    const at = (age + 0.5) / 82;
    shares.push(shares[age]! + exp(-growthPerYear * age * scale) * exp(-(at * at * at * at * at * at * at * at)));
  }
  return shares.map(s => s / shares[OLDEST]!);
};

export function censusOf(economy: TownEconomy, seed: number, folk: Folk, tonneKmDay: number, tradedKgDay: number): Census {
  const heads = economy.town.heads, pyramid = agePyramid(folk), scale = folk.generationYears / 25;
  const ageOfShare = (share: number) => {
    let age = 0;
    while (age < OLDEST - 1 && pyramid[age + 1]! < share) age++;
    return (age + Math.min(1, Math.max(0, (share - pyramid[age]!) / (pyramid[age + 1]! - pyramid[age]!)))) * scale;
  };
  const oldest = (position: number) => ageOfShare(1 - (position + 0.5) / heads);
  const firstBelow = (age: number) => {
    let low = 0, high = heads;
    while (low < high) { const mid = Math.floor((low + high) / 2); if (oldest(mid) < age) high = mid; else low = mid + 1; }
    return low;
  };
  const working: [number, number] = [firstBelow(65 * scale), firstBelow(14 * scale)];
  const hands = working[1] - working[0];
  const wanted = new Map<Role, number>(), trades: [Role, number, string][] = [];
  for (const works of economy.works) {
    const role = works.place as Role;
    trades.push([role, works.workHoursDay / HOURS_PER_WORKER_DAY, works.making]);
    wanted.set(role, (wanted.get(role) ?? 0) + works.workHoursDay / HOURS_PER_WORKER_DAY);
  }
  // source: Smil 2017: a porter carries a fifth of a tonne-km a day; OURS, one trader handles 500 kg a day and one of 200 watches by night
  const service: [Role, number, string | null][] = [['road', tonneKmDay / 0.2, null], ['market', tradedKgDay / 500, null], ['watch', heads / 200, null]];
  const asked = trades.reduce((s, [, n]) => s + n, 0) + service.reduce((s, [, n]) => s + n, 0);
  const rows: [Role, number, string | null][] = [...trades, ...service, ['home', Math.max(0, hands - asked), null]];
  const counts = sharedOut(hands, rows.map(r => r[1]));
  const roles = rows.map(([role, , trade], i) => [role, counts[i]!, trade] as const).filter(r => r[1] > 0);
  return { heads, seed, households: Math.max(1, Math.ceil(heads / folk.householdSize)), ageAt: oldest, working, roles };
}

export function roleOfPosition(census: Census, position: number): { readonly role: Role; readonly trade: string | null; readonly rank: number } {
  const [from, to] = census.working, age = census.ageAt(position);
  if (position < from) return { role: 'elder', trade: null, rank: position };
  if (position >= to) return { role: 'child', trade: null, rank: position - to + (age < 6 ? 0 : 1) };
  let rank = shuffled(position - from, to - from, census.seed);
  for (const [role, count, trade] of census.roles) { if (rank < count) return { role, trade, rank }; rank -= count; }
  return { role: 'home', trade: null, rank };
}

const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
export function shuffled(k: number, of: number, seed: number): number {
  let step = 1 + Math.floor(draw(seed, 'census.step') * Math.max(1, of - 1));
  while (gcd(step, of) !== 1) step++;
  return Number((BigInt(k) * BigInt(step) + BigInt(childOf(seed, 'individual'))) % BigInt(of));
}

export function householdOf(census: Census, position: number): { readonly home: number; readonly kin: readonly number[] } {
  const home = position % census.households, kin: number[] = [];
  for (let p = home; p < census.heads; p += census.households) if (p !== position) kin.push(p);
  return { home, kin };
}
