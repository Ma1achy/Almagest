import { failed, succeeded, type Result } from '../../../core/result';
import { ABILITIES, type AbilityId } from '../settlements/development/abilities';
import { goodOf } from './goods';
import { MAKINGS, type Making } from './makings';
import { WANTED, type Wanted } from './needs';

export interface Circumstances {
  readonly able: ReadonlySet<AbilityId>;
  readonly inWater: boolean;
  readonly woodNearby: boolean;
  readonly oreNearby: boolean;
  readonly coalNearby: boolean;
  readonly nativeMetalNearby: boolean;
  readonly ventsNearby: boolean;
  readonly shellNearby: boolean;
  readonly powerW: number;
  readonly fuelled: boolean;
}
export interface Run {
  readonly making: Making;
  readonly batches: number;
  readonly workHours: number;
  readonly heatJ: number;
  readonly powerJ: number;
}
export interface Flows {
  readonly runs: readonly Run[];
  readonly made: Readonly<Record<string, number>>;
  readonly used: Readonly<Record<string, number>>;
  readonly consumed: Readonly<Record<string, number>>;
  readonly inKg: number;
  readonly outKg: number;
  readonly drawn: { readonly waterKg: number; readonly airKg: number };
  readonly wastedKg: number;
  readonly workHours: number;
  readonly heatJ: number;
  readonly powerJ: number;
  readonly heldInJ: number;
  readonly heldOutJ: number;
  readonly heatOutJ: number;
  readonly missing: readonly { readonly use: Wanted['use']; readonly why: string }[];
}
export type EconomyFault = { readonly kind: 'goods-go-round'; readonly goods: string } | { readonly kind: 'makes-energy'; readonly making: string; readonly shortJ: number };

const RAW: Readonly<Record<string, (c: Circumstances) => boolean>> = {
  'cut wood': c => !c.inWater && c.woodNearby,
  'dig coal': c => !c.inWater && c.coalNearby,
  'dig ore': c => !c.inWater && c.oreNearby,
  'gather native copper': c => c.nativeMetalNearby,
  'gather vent crust': c => c.ventsNearby,
  'gather shell': c => c.inWater && c.shellNearby,
  'fish': c => c.inWater || c.able.has('farming'),
  'gather wild food': () => true,
  'hunt': c => !c.inWater,
  'grow under water': c => c.inWater,
  'grow grain': c => !c.inWater,
  'plough grain with beasts': c => !c.inWater,
  'farm grain by steam': c => !c.inWater,
  'farm grain by current': c => !c.inWater,
  'grow greens': c => !c.inWater,
  'dig clay': c => !c.inWater,
  'quarry': c => !c.inWater,
  'dig salt': () => true,
  'dig sand': c => !c.inWater,
  'gather sea fibre': c => c.inWater,
  'weave on the sea bed': c => c.inWater,
  'shape shell': c => c.inWater,
  'retting': c => !c.inWater,
  'weave': c => !c.inWater,
  'grow tools': c => c.inWater,
  'leach by living things': c => c.inWater,
  'win by current': c => c.ventsNearby,
  'smelt in orbit': () => true,
};

export function runnable(c: Circumstances): { readonly makes: ReadonlyMap<string, Making>; readonly whyNot: ReadonlyMap<string, string> } {
  const makes = new Map<string, Making>(), whyNot = new Map<string, string>();
  const stopped = (m: Making): string | undefined => {
    const lacking = m.needs.find(a => !c.able.has(a));
    if (lacking) return `nobody can yet ${ABILITIES.find(a => a.id === lacking)!.opens}`;
    if (RAW[m.id] && !RAW[m.id]!(c)) return `${m.id} is not possible here`;
    if (m.powerJ > 0 && !(c.powerW > 0)) return 'there is no power';
    if (m.heatJ > 0 && !c.fuelled) return 'there is nothing to burn';
    return undefined;
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const m of MAKINGS) {
      if (stopped(m)) continue;
      const short = m.takes.find(p => !makes.has(p.good)) ?? m.tools.find(p => !makes.has(p.good));
      if (short) continue;
      for (const out of m.gives) {
        const had = makes.get(out.good);
        if (had && hoursPerKg(had, out.good) <= hoursPerKg(m, out.good)) continue;
        if ([...m.takes, ...m.tools].some(p => dependsOn(makes, p.good, out.good))) continue;
        makes.set(out.good, m);
        grew = true;
      }
    }
  }
  for (const m of MAKINGS) for (const out of m.gives) {
    if (makes.has(out.good) || whyNot.has(out.good)) continue;
    const reason = stopped(m) ?? m.takes.filter(p => !makes.has(p.good)).map(p => `no ${p.good}`)[0];
    if (reason) whyNot.set(out.good, reason);
  }
  return { makes, whyNot };
}

const hoursPerKg = (m: Making, good: string) => m.workHours / m.gives.find(p => p.good === good)!.kg;

function dependsOn(makes: ReadonlyMap<string, Making>, good: string, on: string, seen = new Set<string>()): boolean {
  if (good === on) return true;
  if (seen.has(good)) return false;
  seen.add(good);
  const m = makes.get(good);
  return [...m?.takes ?? [], ...m?.tools ?? []].some(p => dependsOn(makes, p.good, on, seen));
}

export function chooseGood(wanted: Wanted, makes: ReadonlyMap<string, Making>): string | undefined {
  return wanted.goods.find(g => makes.has(g));
}

const heldIn = (lines: Making['takes']) => lines.reduce((sum, p) => sum + goodOf(p.good).heldJKg * p.kg, 0);

// source: first law: what goes in as fuel, current and outside heat leaves in what is made or as heat; what is grown or dug with nothing put in brought its energy with it
export function energyOf(making: Making): { readonly takenJ: number; readonly grownJ: number; readonly externalJ: number; readonly inJ: number; readonly outJ: number } {
  const takenJ = heldIn(making.takes), fuelJ = heldIn(making.takes.filter(p => goodOf(p.good).form === 'fuel' || p.good === 'wood'));
  const grownJ = making.takes.length ? 0 : heldIn(making.gives), externalJ = Math.max(0, making.heatJ - fuelJ), outJ = heldIn(making.gives);
  return { takenJ, grownJ, externalJ, inJ: takenJ + grownJ + externalJ + making.powerJ, outJ };
}

export function flowsFor(c: Circumstances, heads: number, days: number): Result<Flows, EconomyFault> {
  const { makes, whyNot } = runnable(c), missing: { use: Wanted['use']; why: string }[] = [], consumed: Record<string, number> = {}, demand = new Map<string, number>();
  for (const wanted of WANTED) {
    if (wanted.use === 'fire' && !c.able.has('fire')) continue;
    const good = chooseGood(wanted, makes);
    if (!good) { missing.push({ use: wanted.use, why: wanted.goods.map(g => whyNot.get(g)).find(Boolean) ?? 'nothing here makes it' }); continue; }
    const kg = wanted.kgPerHeadDay * heads * days;
    consumed[good] = (consumed[good] ?? 0) + kg;
    demand.set(good, (demand.get(good) ?? 0) + kg);
  }
  const order: string[] = [], seen = new Map<string, 'open' | 'done'>();
  const visit = (good: string): boolean => {
    if (seen.get(good) === 'done') return true;
    if (seen.get(good) === 'open') return false;
    seen.set(good, 'open');
    const m = makes.get(good);
    for (const p of [...m?.takes ?? [], ...m?.tools ?? []]) if (p.good !== good && !visit(p.good)) return false;
    seen.set(good, 'done');
    order.push(good);
    return true;
  };
  for (const good of demand.keys()) if (!visit(good)) return failed({ kind: 'goods-go-round', goods: good });
  const batchesOf = new Map<Making, number>(), surplus = new Map<string, number>(), used: Record<string, number> = {};
  for (const good of order.reverse()) {
    const m = makes.get(good)!;
    const short = (demand.get(good) ?? 0) - (surplus.get(good) ?? 0);
    if (short <= 0) continue;
    const batches = short / m.gives.find(p => p.good === good)!.kg;
    batchesOf.set(m, (batchesOf.get(m) ?? 0) + batches);
    for (const out of m.gives) surplus.set(out.good, (surplus.get(out.good) ?? 0) + out.kg * batches);
    for (const p of [...m.takes, ...m.tools]) {
      demand.set(p.good, (demand.get(p.good) ?? 0) + p.kg * batches);
      used[p.good] = (used[p.good] ?? 0) + p.kg * batches;
    }
  }
  const made: Record<string, number> = {}, runs: Run[] = [];
  let inKg = 0, outKg = 0, waterKg = 0, airKg = 0, wastedKg = 0, workHours = 0, heatJ = 0, powerJ = 0, heldOutJ = 0;
  for (const m of MAKINGS) {
    const batches = batchesOf.get(m);
    if (!batches) continue;
    runs.push({ making: m, batches, workHours: m.workHours * batches, heatJ: m.heatJ * batches, powerJ: m.powerJ * batches });
    for (const p of m.takes) inKg += p.kg * batches;
    for (const p of m.gives) { made[p.good] = (made[p.good] ?? 0) + p.kg * batches; outKg += p.kg * batches; heldOutJ += goodOf(p.good).heldJKg * p.kg * batches; }
    for (const w of m.wastes) { wastedKg += w.kg * batches; outKg += w.kg * batches; }
    waterKg += m.draws.waterKg * batches; airKg += m.draws.airKg * batches;
    inKg += (m.draws.waterKg + m.draws.airKg) * batches;
    workHours += m.workHours * batches; heatJ += m.heatJ * batches; powerJ += m.powerJ * batches;
  }
  let externalJ = 0, grownJ = 0, takenJ = 0;
  for (const { making, batches } of runs) {
    const balance = energyOf(making);
    if (balance.outJ > balance.inJ * (1 + 1e-9)) return failed({ kind: 'makes-energy', making: making.id, shortJ: (balance.outJ - balance.inJ) * batches });
    externalJ += balance.externalJ * batches; grownJ += balance.grownJ * batches; takenJ += balance.takenJ * batches;
  }
  const heatOutJ = takenJ + grownJ + powerJ + externalJ - heldOutJ;
  return succeeded({ runs, made, used, consumed, inKg, outKg, drawn: { waterKg, airKg }, wastedKg, workHours, heatJ, powerJ, heldInJ: takenJ + grownJ, heldOutJ, heatOutJ, missing });
}
