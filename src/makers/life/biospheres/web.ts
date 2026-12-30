import type { Moment } from '../../../universe/time/clock';
import { clamp, sat, smooth } from '../../land/terrain/noise';
import type { BarrierGraph, RegionInfo } from './habitat/barriers';
import type { Place, PlaceConditions } from './habitat/conditions';
import type { EraList, RegionKind } from './era-list';
import { bodyOfOneGram, buriedShare, isTall, NO_MATTER, plus, uptakeOf, type Matter } from './habitat/matter';
import { inRealm, livesIn, MEDIA, skillOf, uses, type Realm } from './habitat/media';
import { evaluateNeeds, homeRealm, localVariation, wetFaceOf, type LocalVariant, type NeedEvaluation } from './habitat/niche';
import { withinTolerance, type LifeStage, type Role, type SpeciesRecord } from './record';
import { dayPhaseAt, seasonAt, worldLeafColour, type LifeWorld } from './habitat/world';

const J_PER_GC = 40_000;
const YEAR_S = 365.25 * 86400;
const ROUNDS = 90;

export interface PlaceSpecies {
  readonly record: SpeciesRecord;
  readonly variant: LocalVariant;
  readonly needs: NeedEvaluation;
  readonly reachScore: number;
  readonly eatsGM2Yr: number;
  readonly growsGM2Yr: number;
  readonly eatenGM2Yr: number;
  readonly trophicLevel: number;
  readonly densityPerKm2: number;
  readonly densityPerM2: number;
  readonly biomassKgKm2: number;
  readonly groupSize: number;
  readonly homeRangeM2: number;
  readonly activity: number;
  readonly speedMS: number;
}

export interface Meal { readonly eaterId: string; readonly foodId: string; readonly gCM2Yr: number; readonly shareOfDiet: number; readonly shareOfFood: number; readonly why: string }
export interface EcologicalRelation { readonly kind: 'eats' | 'bears' | 'shades'; readonly fromId: string; readonly toId: string; readonly strength: number; readonly why: string }

export interface MatterYear {
  readonly fixed: Matter;
  readonly given: Matter;
  readonly buried: Matter;
  readonly buriedByRealm: Readonly<Record<Realm, Matter>>;
  readonly left: Matter;
  readonly carriedToLand: Matter;
  readonly carriedToWater: Matter;
}

export interface PlaceWeb {
  readonly address: string;
  readonly moment: Moment;
  readonly ageGyr: number;
  readonly stage: LifeStage;
  readonly place: Place;
  readonly region: RegionInfo | undefined;
  readonly seaRegion: RegionInfo | undefined;
  readonly energyWm2: Readonly<Record<Role, number>>;
  readonly species: readonly PlaceSpecies[];
  readonly meals: readonly Meal[];
  readonly relations: readonly EcologicalRelation[];
  readonly matter: MatterYear;
  readonly richness: Readonly<Record<Role | 'total', number>>;
  readonly cover: { readonly share: number; readonly heightM: number; readonly understoryLight: number; readonly leafColour: readonly [number, number, number] };
  readonly costOps: number;
}

// source: PRIOR, most that each age of life makes of what light and rain allow
const STAGE_SHARE: Readonly<Record<LifeStage, number>> = { lifeless: 0, slime: 0.16, reef: 0.45, forest: 0.85, complex: 1 };

export function productionGM2Yr(face: PlaceConditions, stage: LifeStage): number {
  if (face.depthM > 0) {
    // source: Field and others 1998, some 140 g C a year on each m2 of open sea and 300 to 500 over shelves
    const lit = 1.15 * face.lightShare * (0.35 + 0.85 * Math.exp(-face.depthM / 150)) * smooth(-4, 8, face.meanWarmthC);
    // source: PRIOR, springs feed some 0.02 g C a day for each W of heat above the quiet floor's
    return STAGE_SHARE[stage] * 365 * (lit + 0.02 * Math.max(0, face.heatWm2 - 0.1));
  }
  // source: Lieth 1975, Miami model, g dry matter a year by warmth and by rain; 0.45 of it carbon
  const byWarmth = 3000 / (1 + Math.exp(1.315 - 0.119 * clamp(face.meanWarmthC, -30, 55))), byRain = 3000 * (1 - Math.exp(-0.000664 * Math.max(0, face.rainMmYr)));
  return STAGE_SHARE[stage] * 0.45 * Math.min(byWarmth, byRain) * smooth(0.01, 0.28, face.soilShare) * smooth(1.35, 0.45, face.slope) * smooth(0.01, 0.35, face.lightShare);
}

export function growthByMonth(face: PlaceConditions): number[] {
  const each = face.monthlyWarmthC.map((c, m) => (0.1 + 0.9 * smooth(-4, 18, c)) * (face.depthM > 0 ? 1 : 0.1 + 0.9 * sat((face.monthlyRainMm[m] ?? 0) / 90)));
  const mean = each.reduce((a, x) => a + x, 0) / each.length;
  return each.map(x => x / mean);
}

interface Node { readonly record: SpeciesRecord; readonly variant: LocalVariant; readonly needs: NeedEvaluation; readonly reachScore: number; readonly weight: number; readonly face: PlaceConditions; readonly water: PlaceConditions | undefined }

const hoursMet = (a: SpeciesRecord['ways']['activity'], b: SpeciesRecord['ways']['activity']) => a === b || a === 'always' || b === 'always' ? 1 : a === 'twilight' || b === 'twilight' ? 0.7 : 0.35;

function meetIn(eater: Node, food: Node, place: Place): number {
  const { feeds } = eater.record.media;
  let met = 0;
  for (const m of MEDIA) {
    if (!feeds[m] || m === 'water' && (!eater.water || eater.water !== food.water) || m !== 'water' && m !== 'air' && !place.dry) continue;
    const there = m === 'air' ? livesIn(food.record.media, 'air') + 0.3 * livesIn(food.record.media, 'water') + 0.3 * livesIn(food.record.media, 'land') : m === 'climb' && isTall(food.record) ? 1 : livesIn(food.record.media, m);
    met += feeds[m] * there;
  }
  return met * skillOf(eater.record.media);
}

function appetite(eater: Node, food: Node, place: Place): number {
  const a = eater.record, b = food.record, kg = a.body.massKg.value, foodKg = b.body.massKg.value, met = meetIn(eater, food, place);
  if (met <= 0 || a === b) return 0;
  if (b.role === 'producer' || b.role === 'decomposer') {
    const gut = b.role === 'producer' ? a.gut.plants : a.role === 'hunter' ? 0 : 0.5 * Math.max(a.gut.plants, a.gut.dead);
    if (!gut) return 0;
    const reachM = a.media.feeds.climb > 0 || a.media.feeds.air > 0 ? Infinity : 1.4 * a.body.heightM.value, leavesFromM = isTall(b) ? 0.3 * b.body.heightM.value : 0;
    // source: Cebrian 1999, plant eaters take some 5 to 20 % of what land plants grow and half or more of what floats
    const bite = isTall(b) ? 0.05 : b.media.feeds.water > 0.95 ? 1.4 : 0.14;
    return gut * met * bite * (reachM >= leavesFromM ? 1 : 0.15) * eater.weight;
  }
  if (!a.gut.flesh) return 0;
  // source: Barnes and others 2010, hunters weigh some ten to a thousand times their prey; a pack counts as one larger hunter (Carbone and others 1999)
  const ratio = Math.log10(kg * Math.sqrt(a.body.groupSize.value > 2 && a.role === 'hunter' ? a.body.groupSize.value : 1) / foodKg);
  if (ratio < -0.3) return 0;
  const size = Math.exp(-(((ratio - 1.4) / 1.3) ** 2)), quick = a.body.speedMS.value, away = b.body.speedMS.value, chase = 0.3 + 0.7 * quick / Math.max(1e-6, quick + away);
  const armour = b.coat.kind === 'plates' || b.coat.kind === 'shell' ? 0.6 : 1;
  return a.gut.flesh * met * size * chase * armour * hoursMet(a.ways.activity, b.ways.activity) * eater.weight;
}

const fieldW = (node: Node): number => {
  const kg = Math.max(1e-6, node.record.body.massKg.value * node.variant.massScale), warm = node.record.coat.tags.includes('endotherm'), c = node.face.meanWarmthC;
  // source: Kleiber 1932 at rest, three times as much in the field (Nagy 2005), ectotherms twice as much for each 10 K
  return 3 * (warm ? 3.4 : 0.35) * kg ** 0.75 * (warm ? 1 + 0.015 * Math.max(0, 15 - c) : 2 ** clamp((c - 20) / 10, -2.5, 2.5));
};

interface WebAsk { readonly world: LifeWorld; readonly list: EraList; readonly barriers: BarrierGraph; readonly place: Place; readonly without?: ReadonlySet<string>; readonly with?: ReadonlySet<string>; readonly cleared?: boolean }

function crownNodes({ world, list, place, without, with: brought, cleared }: WebAsk, region: RegionInfo | undefined, sea: RegionInfo | undefined) {
  const kinds: RegionKind[] = [...region ? list.ofRegion(region) : [], ...sea ? list.ofRegion(sea) : []], here = new Set(kinds.map(k => k.species.id));
  for (const id of brought ?? []) { const species = here.has(id) ? undefined : list.find(id); if (species) kinds.push({ species, reachScore: 1, reason: 'Brought here' }); }
  const nodeOf = ({ species, reachScore }: RegionKind, light?: number): Node[] => {
    if (without?.has(species.id) || cleared && species.role === 'producer' && homeRealm(species) === 'dry') return [];
    const needs = evaluateNeeds(species, place, light), wet = homeRealm(species) === 'wet', water = uses(species.media, 'water') ? wetFaceOf(species, place) : undefined, face = wet ? water : place.dry ?? water;
    if (needs.fit <= 0 || !face) return [];
    return [{ record: species, variant: localVariation(species, place, wet ? sea : region, world.worldSeed), needs, reachScore, weight: needs.fit ** 1.6 * reachScore, face, water }];
  };
  const crowns = kinds.filter(k => isTall(k.species)).flatMap(k => nodeOf(k)), { dry } = place;
  const top = crowns.reduce((most, n) => Math.max(most, n.needs.fit), 0), crownShare = dry ? sat(0.94 * top * smooth(0.05, 0.35, dry.wetness) * smooth(0.03, 0.25, dry.soilShare)) : 0;
  const heightM = crowns.reduce((most, n) => Math.max(most, n.record.body.heightM.value * n.variant.heightScale), 0) * (0.55 + 0.45 * crownShare);
  const lai = crowns.length ? crowns.reduce((a, n) => a + n.record.body.lai.value, 0) / crowns.length * crownShare : 0, understoryLight = (dry?.lightShare ?? 0) * Math.exp(-0.48 * lai);
  return { kinds, nodeOf, crowns, cover: { share: crownShare, heightM, understoryLight } };
}

function nodesHere(ask: WebAsk, region: RegionInfo | undefined, sea: RegionInfo | undefined) {
  const { kinds, nodeOf, crowns, cover } = crownNodes(ask, region, sea);
  const rest = kinds.filter(k => !isTall(k.species)).flatMap(k => nodeOf(k, k.species.role === 'producer' || k.species.role === 'decomposer' ? cover.understoryLight : undefined));
  return { nodes: [...crowns, ...rest].sort((a, b) => a.record.id < b.record.id ? -1 : 1), cover, looked: kinds.length };
}

export function needsWetForCover({ list, without, with: brought, cleared }: Omit<WebAsk, 'place'>, region: RegionInfo | undefined, elevationM: number): boolean {
  if (cleared) return false;
  const kinds: RegionKind[] = region ? [...list.ofRegion(region)] : [];
  const here = new Set(kinds.map(k => k.species.id));
  for (const id of brought ?? []) { const species = here.has(id) ? undefined : list.find(id); if (species) kinds.push({ species, reachScore: 1, reason: 'Brought here' }); }
  return kinds.some(({ species }) => isTall(species) && !without?.has(species.id) && uses(species.media, 'water') && withinTolerance(species.needs.depthM, elevationM) > 0);
}

export function coverAtPlace(ask: WebAsk): PlaceWeb['cover'] {
  const { world, barriers, place } = ask;
  const region = place.dry ? barriers.regionAt(place.dir, false) : undefined;
  const seaRegion = place.wet || place.fresh ? barriers.regionAt(place.dir, true) : undefined;
  const { cover } = crownNodes(ask, region, seaRegion);
  return { ...cover, leafColour: worldLeafColour(world.starTempK) };
}

const POOLS = [{ realm: 'dry', of: 'litter' }, { realm: 'dry', of: 'bodies' }, { realm: 'wet', of: 'litter' }, { realm: 'wet', of: 'bodies' }] as const;
type Pool = typeof POOLS[number];
const digsIn = ({ record, weight }: Node, { realm, of }: Pool): number => {
  if (record.role === 'producer' || record.role === 'decomposer' || (record.role === 'hunter') !== (of === 'bodies')) return 0;
  return record.gut.dead * inRealm(record.media.feeds, realm) * weight * 0.3;
};
const breaksIn = ({ record, weight }: Node, { realm }: Pool): number => record.role === 'decomposer' && homeRealm(record) === realm ? weight : 0;

export function solvePlaceWeb(ask: WebAsk): PlaceWeb {
  const { world, list, barriers, place } = ask, { dry } = place;
  const region = dry ? barriers.regionAt(place.dir, false) : undefined, seaRegion = place.wet || place.fresh ? barriers.regionAt(place.dir, true) : undefined;
  const { nodes, cover, looked } = nodesHere(ask, region, seaRegion), n = nodes.length;
  const areaOf = (face: PlaceConditions | undefined) => face === place.wet ? 1 - place.landShare : face === place.fresh ? place.freshShare : place.landShare - place.freshShare;

  const grown = new Float64Array(n), eaten = new Float64Array(n), fixed = new Float64Array(n);
  for (const face of [dry, place.wet, place.fresh]) {
    if (!face) continue;
    const mine = nodes.map((node, i) => ({ node, i })).filter(({ node }) => node.record.role === 'producer' && node.face === face);
    const layered = (node: Node) => node.weight * (face !== dry ? 1 : isTall(node.record) ? cover.share : 1 - 0.85 * cover.share), all = mine.reduce((a, { node }) => a + layered(node), 0);
    const made = all > 0 ? productionGM2Yr(face, list.stage) * areaOf(face) * sat(0.35 + 0.65 * Math.max(...mine.map(({ node }) => node.needs.fit))) : 0;
    for (const { node, i } of mine) fixed[i] = grown[i] = all > 0 ? made * layered(node) / all : 0;
  }

  const wants = nodes.map(eater => eater.record.role === 'producer' || eater.record.role === 'decomposer' ? null : Float64Array.from(nodes, food => appetite(eater, food, place)));
  const pull = Float64Array.from(nodes, (_, i) => wants.reduce((a, w) => a + (w?.[i] ?? 0), 0));
  const foodOf = nodes.map(node => node.record.role === 'producer' ? isTall(node.record) ? 'wood' as const : 'leaf' as const : 'flesh' as const), bodies = nodes.map(node => bodyOfOneGram(node.record));
  const realmPart = (node: Node, realm: Realm) => { const { rests, feeds } = node.record.media; return (inRealm(rests, realm) + inRealm(feeds, realm)) / 2; };
  const poolPart = nodes.map(node => { const wet = node.record.role === 'producer' ? Number(homeRealm(node.record) === 'wet') : seaRegion ? realmPart(node, 'wet') : 0; return { dry: region ? 1 - wet : 0, wet: region ? wet : 1 }; });
  const digs = POOLS.map(pool => Float64Array.from(nodes, node => digsIn(node, pool))), breaks = POOLS.map(pool => Float64Array.from(nodes, node => breaksIn(node, pool)));
  const sum = (l: ArrayLike<number>) => { let a = 0; for (let i = 0; i < l.length; i++) a += l[i]!; return a; };
  const digsAll = digs.map(sum), breaksAll = breaks.map(sum), buriedOf: Record<Realm, number> = { dry: dry ? buriedShare(dry) : 0, wet: place.wet ? buriedShare(place.wet) : place.fresh ? buriedShare(place.fresh) : 0 };
  const stays = POOLS.map((_, k) => 1 / (1 + digsAll[k]!)), buries = POOLS.map((pool, k) => breaksAll[k]! > 0 ? buriedOf[pool.realm] : 0);

  let dead: Matter[] = POOLS.map(() => NO_MATTER);
  const flows: Float64Array[] = nodes.map(() => new Float64Array(n)), fromDead = POOLS.map(() => new Float64Array(n)), eats = new Float64Array(n);
  let waste: Matter[] = nodes.map(() => NO_MATTER), costOps = looked;
  const deadTo = (k: number, j: number): number => nodes[j]!.record.role !== 'decomposer' ? digs[k]![j]! * stays[k]! : breaksAll[k]! > 0 ? stays[k]! * (1 - buries[k]!) * breaks[k]![j]! / breaksAll[k]! : 0;
  const given: Matter[] = nodes.map(() => NO_MATTER);
  for (let round = 0; round < ROUNDS; round++) {
    const next = new Float64Array(n);
    waste = nodes.map(() => NO_MATTER);
    for (let j = 0; j < n; j++) {
      const { record } = nodes[j]!, w = wants[j];
      let intake = 0, taken = NO_MATTER, gains = 0, left = NO_MATTER;
      const meal = (gC: number, food: Matter, from: 'leaf' | 'wood' | 'flesh' | 'dead') => {
        if (gC <= 0) return;
        const u = uptakeOf(record, food, from);
        intake += gC; gains += gC * u.grown; taken = plus(taken, food, gC * u.taken); left = plus(left, food, gC * (1 - u.taken));
      };
      if (w) for (let i = 0; i < n; i++) { flows[j]![i] = grown[i]! * w[i]! / (1 + pull[i]!); meal(flows[j]![i]!, bodies[i]!, foodOf[i]!); }
      if (record.role !== 'producer') for (let k = 0; k < POOLS.length; k++) {
        const pool = dead[k]!, gC = fromDead[k]![j] = pool.C * deadTo(k, j);
        if (pool.C > 0) meal(gC, { C: 1, N: pool.N / pool.C, P: pool.P / pool.C }, 'dead');
      }
      next[j] = record.role === 'producer' ? fixed[j]! : gains;
      eats[j] = intake; waste[j] = left; given[j] = record.role === 'producer' ? NO_MATTER : plus(taken, bodies[j]!, -gains);
    }
    let moved = 0;
    for (let j = 0; j < n; j++) { moved = Math.max(moved, Math.abs(next[j]! - grown[j]!)); grown[j] = next[j]!; }
    const now: Matter[] = POOLS.map(() => NO_MATTER);
    for (let i = 0; i < n; i++) {
      eaten[i] = grown[i]! * pull[i]! / (1 + pull[i]!);
      const animal = foodOf[i] === 'flesh' && nodes[i]!.record.role !== 'decomposer', died = grown[i]! - eaten[i]!;
      POOLS.forEach(({ realm, of }, k) => { now[k] = plus(plus(now[k]!, of === 'litter' ? waste[i]! : NO_MATTER, poolPart[i]![realm]), bodies[i]!, (of === 'bodies') === animal ? died * poolPart[i]![realm] : 0); });
    }
    for (let k = 0; k < POOLS.length; k++) moved = Math.max(moved, Math.abs(now[k]!.C - dead[k]!.C));
    dead = now; costOps += n * n;
    if (moved < 1e-13) break;
  }

  const buriedByRealm: Record<Realm, Matter> = { dry: NO_MATTER, wet: NO_MATTER };
  for (const [k, { realm }] of POOLS.entries()) {
    buriedByRealm[realm] = plus(buriedByRealm[realm], dead[k]!, stays[k]! * buries[k]!);
  }
  const leftOver = POOLS.reduce((a, _, k) => breaksAll[k]! > 0 ? a : plus(a, dead[k]!, stays[k]!), NO_MATTER);
  const carried = (to: Realm) => nodes.reduce((a, node, j) => {
    const from: Realm = to === 'dry' ? 'wet' : 'dry';
    if (node.record.role === 'producer' || node.record.role === 'decomposer') return a;
    const brought = nodes.reduce((b, food, i) => homeRealm(food.record) === from ? plus(b, bodies[i]!, flows[j]![i]!) : b, NO_MATTER);
    return plus(a, brought, poolPart[j]![to]);
  }, NO_MATTER);

  const { month } = seasonAt(ask.place.date, world.yearS), day = dayPhaseAt(place.date, world.dayS, place.dir, world.tidallyLocked);
  const activeNow = ({ ways }: SpeciesRecord, face: PlaceConditions) => sat((ways.seasonal === 'dormant' ? smooth(-2, 10, face.monthlyWarmthC[month]!) : 1)
    * (ways.activity === 'always' ? 1 : ways.activity === 'day' ? 0.2 + 0.8 * day : ways.activity === 'night' ? 1 - 0.8 * day : 0.35 + 0.65 * (1 - Math.abs(2 * day - 1))));
  const level = new Float64Array(n).fill(1);
  for (let round = 0; round < 12; round++) for (let j = 0; j < n; j++) if (eats[j]) level[j] = 1 + (nodes.reduce((a, _, i) => a + flows[j]![i]! * level[i]!, 0) + fromDead.reduce((a, l, k) => a + l[j]! * (POOLS[k]!.of === 'bodies' ? 2 : 1), 0)) / eats[j]!;

  const species = nodes.map((node, j): PlaceSpecies => {
    const { record, variant } = node, kg = Math.max(1e-6, record.body.massKg.value * variant.massScale), still = record.role === 'producer' && homeRealm(record) === 'dry';
    const respired = record.role === 'producer' ? 0 : given[j]!.C * J_PER_GC / YEAR_S, crownM = Math.max(0.02, record.body.canopyRadiusM.value * variant.heightScale);
    const mine = nodes.filter(o => o.record.role === 'producer' && isTall(o.record) === isTall(record) && homeRealm(o.record) === 'dry').reduce((a, o) => a + o.weight, 0);
    const room = (isTall(record) ? cover.share : 1 - cover.share) * place.landShare * node.weight / Math.max(mine, 1e-12);
    // source: standing plants by the room of their crowns; what floats and breaks down by growth over the length of a life, a tenth of a body being carbon (Bar-On, Phillips & Milo 2018)
    const perM2 = still ? room / (Math.PI * crownM ** 2) : record.role === 'producer' || record.role === 'decomposer' ? grown[j]! * record.body.generationYr.value / (100 * kg) : respired / fieldW(node);
    return {
      record, variant, needs: node.needs, reachScore: node.reachScore, eatsGM2Yr: eats[j]!, growsGM2Yr: grown[j]!, eatenGM2Yr: eaten[j]!, trophicLevel: level[j]!, densityPerM2: perM2, densityPerKm2: perM2 * 1e6, biomassKgKm2: perM2 * 1e6 * kg,
      groupSize: Math.max(1, Math.round(record.body.groupSize.value)), homeRangeM2: record.body.homeRangeM2.value * variant.massScale, activity: activeNow(record, node.face), speedMS: record.body.speedMS.value * Math.sqrt(variant.heightScale),
    };
  }).filter(s => s.densityPerKm2 > 1e-4);
  const there = new Map(species.map(s => [s.record.id, s]));
  const meals: Meal[] = nodes.flatMap((eater, j) => nodes.flatMap((food, i) => {
    const gC = flows[j]![i]!;
    if (gC < 1e-9 || !there.has(eater.record.id) || !there.has(food.record.id)) return [];
    const media = MEDIA.filter(m => eater.record.media.feeds[m] > 0 && livesIn(food.record.media, m) > 0).join(', ');
    return [{ eaterId: eater.record.id, foodId: food.record.id, gCM2Yr: gC, shareOfDiet: gC / eats[j]!, shareOfFood: gC / grown[i]!, why: `${eater.record.name} meets ${food.record.name} in ${media || 'the air'}` }];
  }));
  const energy = (role: Role) => nodes.reduce((a, node, j) => node.record.role === role ? a + (role === 'producer' ? grown[j]! : given[j]!.C) : a, 0) * J_PER_GC / YEAR_S;
  const count = (role: Role) => species.filter(s => s.record.role === role).length;
  return {
    address: world.address, moment: place.date, ageGyr: list.ageGyr, stage: list.stage, place, region, seaRegion, species: species.sort((a, b) => b.densityPerKm2 - a.densityPerKm2 || (a.record.id < b.record.id ? -1 : 1)), meals,
    energyWm2: { producer: energy('producer'), eater: energy('eater'), hunter: energy('hunter'), decomposer: energy('decomposer') },
    relations: relationsOf(species, meals, cover.share),
    matter: { fixed: nodes.reduce((a, _, i) => plus(a, bodies[i]!, fixed[i]!), NO_MATTER), given: given.reduce((a, g) => plus(a, g), NO_MATTER), buried: plus(buriedByRealm.dry, buriedByRealm.wet), buriedByRealm, left: leftOver, carriedToLand: carried('dry'), carriedToWater: carried('wet') },
    richness: { total: species.length, producer: count('producer'), eater: count('eater'), hunter: count('hunter'), decomposer: count('decomposer') },
    cover: { ...cover, leafColour: worldLeafColour(world.starTempK) }, costOps,
  };
}

const RELATED = 4;
function relationsOf(species: readonly PlaceSpecies[], meals: readonly Meal[], crownShare: number): EcologicalRelation[] {
  const eats = meals.map(({ eaterId, foodId, shareOfDiet, why }): EcologicalRelation => ({ kind: 'eats', fromId: eaterId, toId: foodId, strength: shareOfDiet, why }));
  const shares = (a: SpeciesRecord, b: SpeciesRecord) => homeRealm(a) === homeRealm(b), hosts = species.filter(s => isTall(s.record) || s.record.cladeId === 'clade:sea:coral').slice(0, RELATED);
  const low = species.filter(s => s.record.role === 'producer' && s.record.body.heightM.value < 2.2 || s.record.role === 'decomposer').slice(0, RELATED);
  const shades = hosts.flatMap(({ record: host }) => low.filter(({ record }) => record !== host && shares(host, record)).map(({ record }): EcologicalRelation => ({ kind: 'shades', fromId: host.id, toId: record.id, strength: crownShare, why: `${host.name} takes light from ${record.name}` })));
  const bears = hosts.flatMap(({ record: host }) => species.filter(({ record }) => record !== host && shares(host, record) && (record.role === 'decomposer' || record.media.rests.climb > 0 || record.cladeId === 'clade:flora:moss')).slice(0, RELATED)
    .map(({ record, needs }): EcologicalRelation => ({ kind: 'bears', fromId: host.id, toId: record.id, strength: needs.fit, why: `${record.name} lives on ${host.name}` })));
  return [...eats, ...shades, ...bears];
}
