import { byName, draw } from '../../../../core/random/chain';
import { BoundedMap } from '../../../../core/memory/cache';
import { lifeStageAt } from '../habitat/world';
import type { LifeStage } from '../record';
import { climateAt, type Climate } from './planet/climate';
import { linkOpen, provinceK, type Atlas, type Province } from './planet/places';
import type { LineageWorld } from './planet/setting';

export type Guild = 'mat' | 'weed' | 'sifter' | 'snapper' | 'plant' | 'rot' | 'grazer' | 'hunter';

export interface GuildRecord {
  readonly guild: Guild;
  readonly sea: boolean | 'both';
  readonly from: LifeStage;
  readonly eats: readonly Guild[];
  readonly coldK: number;
  readonly hotK: number;
  readonly frail: number;
}

// source: PRIOR, the warmth each way of life can stand (microbes to 122 C, Takai and others 2008; plants and animals far less, Portner 2001) and how readily a crisis kills it (Raup & Sepkoski 1982, large hunters go first)
export const GUILDS: readonly GuildRecord[] = [
  { guild: 'mat', sea: 'both', from: 'slime', eats: [], coldK: 253, hotK: 373, frail: 0.1 },
  { guild: 'weed', sea: true, from: 'reef', eats: [], coldK: 243, hotK: 313, frail: 0.5 },
  { guild: 'sifter', sea: true, from: 'reef', eats: ['weed', 'mat'], coldK: 245, hotK: 310, frail: 0.6 },
  { guild: 'snapper', sea: true, from: 'reef', eats: ['sifter'], coldK: 245, hotK: 308, frail: 0.85 },
  { guild: 'plant', sea: false, from: 'forest', eats: [], coldK: 258, hotK: 318, frail: 0.45 },
  { guild: 'rot', sea: false, from: 'forest', eats: ['plant'], coldK: 255, hotK: 333, frail: 0.2 },
  { guild: 'grazer', sea: false, from: 'forest', eats: ['plant'], coldK: 258, hotK: 313, frail: 0.8 },
  { guild: 'hunter', sea: false, from: 'forest', eats: ['grazer'], coldK: 258, hotK: 312, frail: 1 },
];
const RANK: Readonly<Record<LifeStage, number>> = { lifeless: 0, slime: 1, reef: 2, forest: 3, complex: 4 };

export const STEP_GYR = 0.004;
// source: PRIOR, how often a kind crosses open water to an empty land in one step (Gillespie and others 2012, long distance dispersal is rare but sure over millions of years)
const JUMP = 0.05;
// source: PRIOR from the five great dyings of the last 0.54 Gyr (Raup & Sepkoski 1982), one crisis of some size in each 64 Myr
const CRISIS_GYR = 0.064, CRISIS_ODDS = 0.7;
export const stepOf = (ageGyr: number) => Math.floor(ageGyr / STEP_GYR + 1e-9);

export interface Branch {
  readonly id: string;
  readonly guild: Guild;
  readonly parent: string | undefined;
  readonly bornStep: number;
  readonly home: number;
  readonly cause: Cause;
}
export type Cause = 'first' | 'parted' | 'filled' | 'arrived';
export interface Ending { readonly id: string; readonly step: number; readonly why: string }

export interface Occupancy {
  readonly step: number;
  readonly climate: Climate;
  readonly held: ReadonlyMap<Guild, ReadonlyMap<number, string>>;
  readonly branches: ReadonlyMap<string, Branch>;
  readonly endings: readonly Ending[];
}

export function crisisIn(seed: number, cell: number): { readonly ageGyr: number; readonly severity: number } | undefined {
  const s = byName(seed, 'land', `crisis:${cell}`);
  if (draw(s, 'lineage.held') >= CRISIS_ODDS) return undefined;
  return { ageGyr: (cell + draw(s, 'lineage.when')) * CRISIS_GYR, severity: draw(s, 'lineage.size') ** 2 };
}

interface Shock { readonly severity: number; readonly why: string }
function shockAt(world: LineageWorld, step: number): Shock | undefined {
  const cell = Math.floor(step * STEP_GYR / CRISIS_GYR);
  let worst: Shock | undefined;
  for (const c of [cell - 1, cell]) {
    const crisis = crisisIn(world.seed, c);
    if (crisis && stepOf(crisis.ageGyr) === step) worst = { severity: crisis.severity, why: 'a crisis of the world' };
  }
  for (const change of world.changes) {
    if (change.kind === 'extinct' || stepOf(change.sinceGyr) !== step) continue;
    const before = climateAt({ ...world, changes: world.changes.filter(c => c !== change) }, change.sinceGyr), after = climateAt(world, change.sinceGyr);
    // source: PRIOR, a sudden change of 10 K or of a tenth of the world's surface in sea is a crisis of the first size
    const severity = Math.min(1, Math.abs(after.meanK - before.meanK) / 10 + Math.abs(after.seaShare - before.seaShare) * 10);
    if (!worst || severity > worst.severity) worst = { severity, why: `the change of ${change.kind}` };
  }
  return worst;
}

export function componentsOf(open: readonly (readonly [number, number])[], members: readonly number[]): number[][] {
  const root = new Map(members.map(m => [m, m]));
  const find = (x: number): number => { while (root.get(x) !== x) x = root.get(x)!; return x; };
  for (const [a, b] of open) if (root.has(a) && root.has(b)) { const x = find(a), y = find(b); if (x !== y) root.set(Math.max(x, y), Math.min(x, y)); }
  const out = new Map<number, number[]>();
  for (const m of members) { const r = find(m); out.set(r, [...out.get(r) ?? [], m]); }
  return [...out.values()];
}

interface State { readonly step: number; readonly held: Map<Guild, Map<number, string>>; readonly branches: Map<string, Branch>; readonly endings: Ending[] }

function habitable(world: LineageWorld, g: GuildRecord, p: Province, climate: Climate): boolean {
  if (g.sea !== 'both' && p.sea !== g.sea) return false;
  if (p.sea ? climate.seaShare <= 0 : p.heightM <= climate.seaLevelM) return false;
  const k = provinceK(world.seed, p, climate);
  return k >= g.coldK && k <= g.hotK;
}

function step(world: LineageWorld, atlas: Atlas, state: State, at: number): State {
  const ageGyr = at * STEP_GYR, climate = climateAt(world, ageGyr), shock = shockAt(world, at);
  const stage = lifeStageAt({ worldSeed: world.seed, ageGyr, oxygenShare: world.oxygenShare, oxygenAgeGyr: world.ageGyr, liquidSea: climate.seaShare > 0, imagined: 0, pressurePa: world.pressurePa, meanWarmthK: climate.meanK }, ageGyr).stage;
  const open = atlas.links.filter(l => linkOpen(world.seed, atlas, l, climate)).map(l => [l.a, l.b] as const);
  const removed = new Set(world.changes.flatMap(c => c.kind === 'extinct' && stepOf(c.sinceGyr) === at ? [c.lineage] : []));
  const held = new Map<Guild, Map<number, string>>(), branches = new Map(state.branches), endings = [...state.endings];

  for (const g of GUILDS) {
    const old = state.held.get(g.guild) ?? new Map<number, string>(), now = new Map<number, string>();
    held.set(g.guild, now);
    if (RANK[stage] < RANK[g.from]) continue;
    const fed = (p: number) => !g.eats.length || g.eats.some(food => held.get(food)!.has(p));
    const fit = atlas.provinces.filter(p => habitable(world, g, p, climate) && fed(p.index)).map(p => p.index);
    const fits = new Set(fit);
    const struck = new Set<number>();
    for (const [p, id] of old) {
      const killed = shock && draw(byName(world.seed, 'land', `dies:${g.guild}:${atlas.provinces[p]!.name}:${at}`), 'lineage.dies') < shock.severity * g.frail;
      if (killed || removed.has(id)) struck.add(p);
      else if (fits.has(p)) now.set(p, id);
    }
    const born = (id: string, parent: string | undefined, home: number, cause: Cause) => branches.set(id, { id, guild: g.guild, parent, bornStep: at, home, cause });

    for (const id of new Set(now.values())) {
      const mine = [...now].filter(([, v]) => v === id).map(([p]) => p), parts = componentsOf(open, mine).sort((a, b) => b.length - a.length || a[0]! - b[0]!);
      for (const part of parts.slice(1)) {
        const child = `${id}/${at}-${part[0]}`;
        born(child, id, part[0]!, 'parted');
        for (const p of part) now.set(p, child);
      }
    }
    // source: PRIOR, what a crisis empties stays empty for one step before others move in (recovery took millions of years after the great dyings, Alroy 2008)
    const empty = fit.filter(p => !now.has(p) && !struck.has(p));
    const given = new Map<number, string>();
    for (const part of componentsOf(open, empty)) {
      const near = open.flatMap(([a, b]) => part.includes(a) && now.has(b) ? [now.get(b)!] : part.includes(b) && now.has(a) ? [now.get(a)!] : []).sort();
      const donor = near[0];
      if (donor) {
        const child = `${donor}+${at}-${part[0]}`;
        born(child, donor, part[0]!, 'filled');
        for (const p of part) given.set(p, child);
      } else if (!now.size) {
        const last = [...state.branches.values()].filter(x => x.guild === g.guild).at(-1)?.id;
        const child = last ? `${last}~${at}-${part[0]}` : `${g.guild}:${part[0]}@${at}`;
        born(child, last, part[0]!, last ? 'arrived' : 'first');
        for (const p of part) given.set(p, child);
      } else if (draw(byName(world.seed, 'land', `crosses:${g.guild}:${part[0]}:${at}`), 'lineage.crosses') < JUMP) {
        const from = [...now.values()].sort()[0]!, child = `${from}^${at}-${part[0]}`;
        born(child, from, part[0]!, 'arrived');
        for (const p of part) given.set(p, child);
      }
    }
    for (const [p, id] of given) now.set(p, id);
    const alive = new Set(now.values());
    for (const id of new Set(old.values())) if (!alive.has(id)) {
      const why = removed.has(id) ? 'it was taken out' : shock ? shock.why : [...old].some(([p, v]) => v === id && !fits.has(p)) ? 'its places went' : 'another took its places';
      endings.push({ id, step: at, why });
    }
  }
  return { step: at, held, branches, endings };
}

export interface Tree {
  at(ageGyr: number): Occupancy;
}

const BLOCK = 64;
export function treeOf(world: LineageWorld, atlas: Atlas): Tree {
  const blocks = new BoundedMap<number, State>(64);
  const empty = (at: number): State => ({ step: at, held: new Map(), branches: new Map(), endings: [] });
  const stateAt = (at: number): State => {
    let from = Math.floor(at / BLOCK) * BLOCK, state: State | undefined;
    while (from > 0 && !(state = blocks.get(from))) from -= BLOCK;
    state ??= empty(-1);
    for (let k = state.step + 1; k <= at; k++) {
      state = step(world, atlas, state, k);
      if (k % BLOCK === 0) blocks.set(k, state);
    }
    return state;
  };
  return {
    at(ageGyr) {
      const at = stepOf(ageGyr), state = stateAt(at);
      return { ...state, climate: climateAt(world, at * STEP_GYR) };
    },
  };
}
