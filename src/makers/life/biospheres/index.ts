import { broken, succeeded, type Result } from '../../../core/result';
import { direction } from '../../../core/math/geometry/cube';
import { YEAR_S, type Moment, seconds } from '../../../universe/time/clock';
import { BARRIER_GRID, measuredBarriers, type BarrierGraph, type Dir3, type RegionInfo } from './habitat/barriers';
import type { ConditionsDoor, ConditionsFault, Place } from './habitat/conditions';
import { kindsListedByEra, type EraList, type RegionKind } from './era-list';
import { speciesFactSheet, type SpeciesFactSheet } from './fact-sheet';
import { cubeCellAreaM2, sumsOver, type CellSums, type SphereCell } from './fields';
import { fuelsAt, type Fuels } from './habitat/fuels';
import { differences, settledShare, type Difference } from './losses';
import { animalPopulationsForMinds, type MindsSummary } from './minds';
import { numbersNow, type NumbersNow } from './habitat/swings';
import { coverAtPlace, needsWetForCover, solvePlaceWeb, type PlaceWeb } from './web';
import type { Answer } from '../../../universe/address/faces';
import type { LifeWorld } from './habitat/world';

export type { LifeWorld, LifeChange } from './habitat/world';
export type { Dir3 } from './habitat/barriers';
export type { ConditionsFault, Place, PlaceConditions, WaterHere } from './habitat/conditions';
export type { PlaceSpecies, PlaceWeb } from './web';
export type { SpeciesRecord, Role } from './record';
export { conditionsDoor, movedTo, PATCH_M, UPPER_M } from './habitat/conditions';
export { cubeCellAreaM2, fireRisk, isAnimal } from './fields';
export { evaluateNeeds, homeRealm } from './habitat/niche';
export { isTall } from './habitat/matter';

interface RegionLife { readonly stage: EraList['stage']; readonly why: string; readonly ageGyr: number; readonly clades: EraList['clades']; readonly kinds: readonly RegionKind[]; readonly region: RegionInfo }
type Asked<T> = Result<T, ConditionsFault>;

export interface WorldLife {
  readonly world: LifeWorld;
  readonly barriers: BarrierGraph;
  readonly conditions: ConditionsDoor;
  regionLife(dir: Dir3, date: Moment, sea?: boolean): RegionLife | undefined;
  webAt(dir: Dir3, date: Moment, cellM?: number): Asked<PlaceWeb>;
  coverAt(dir: Dir3, date: Moment, cellM?: number): Asked<PlaceWeb['cover']>;
  numbersAt(dir: Dir3, date: Moment, cellM?: number): Asked<readonly NumbersNow[]>;
  mindsAt(dir: Dir3, areaM2: number, areaKey: string, date: Moment, cellM?: number): Asked<MindsSummary>;
  whatIfGone(dir: Dir3, date: Moment, ids: readonly string[], cellM?: number): Asked<readonly Difference[]>;
  factSheet(id: string, dir: Dir3, date: Moment, cellM?: number): Asked<SpeciesFactSheet | undefined>;
  sums(cell: SphereCell, leafLevel: number, date: Moment): Asked<CellSums>;
  fuelsAt(dir: Dir3, date: Moment): Asked<Fuels>;
}

const within = (a: Dir3, b: Dir3, angle: number) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) <= angle;

export function worldLife(world: LifeWorld, conditions: ConditionsDoor, barrierGrid = BARRIER_GRID): WorldLife {
  const built = measuredWorldLife(world, conditions, barrierGrid);
  return built.ok ? built.value : broken(`worldLife receives available terrain, got ${built.error.kind}`);
}

export function measuredWorldLife(world: LifeWorld, conditions: ConditionsDoor, barrierGrid = BARRIER_GRID, knownBarriers?: BarrierGraph): Answer<WorldLife> {
  const measured = knownBarriers ? succeeded(knownBarriers) : measuredBarriers(conditions.heightAt, world.radiusM, barrierGrid, world.liquidSea);
  if (!measured.ok) return measured;
  const barriers = measured.value, listAt = kindsListedByEra(world, barriers, conditions);
  const changes = [...world.changes ?? []].sort((a, b) => a.sinceMoment < b.sinceMoment ? -1 : a.sinceMoment > b.sinceMoment ? 1 : 0);
  const editsFor = (dir: Dir3, upTo: number, gone: readonly string[] = []) => {
    const now = changes.slice(0, upTo).filter(c => !c.dir || within(dir, c.dir, (c.radiusM ?? 0) / world.radiusM)), without = new Set(gone), brought = new Set<string>();
    for (const { kind, speciesId } of now) { if (!speciesId) continue; if (kind === 'extinct') { without.add(speciesId); brought.delete(speciesId); } else if (kind === 'introduce') { brought.add(speciesId); without.delete(speciesId); } }
    return { without, with: brought, cleared: now.some(c => c.kind === 'clear') };
  };
  const solve = (place: Place, upTo: number, gone: readonly string[] = []) =>
    solvePlaceWeb({ world, list: listAt(place.date), barriers, place, ...editsFor(place.dir, upTo, gone) });
  const past = (date: Moment) => changes.filter(c => c.sinceMoment <= date).length;
  const at = <T>(dir: Dir3, date: Moment, of: (place: Place) => T, cellM?: number): Asked<T> => { const place = conditions.at(dir, date, cellM); return place.ok ? succeeded(of(place.value)) : place; };
  let last: { readonly place: Place; readonly web: PlaceWeb } | undefined;
  // source: OURS, whoever counts the animals of a place asks next for its web, which is the one they were counted from
  const settled = (place: Place): PlaceWeb => (last?.place === place ? last : last = { place, web: settle(place) }).web;
  const settle = (place: Place): PlaceWeb => {
    let web = solve(place, 0);
    const density = new Map(web.species.map(s => [s.record.id, s.densityPerKm2]));
    for (let k = 1; k <= past(place.date); k++) {
      const next = solve(place, k), change = changes[k - 1]!, sinceYr = seconds(place.date - change.sinceMoment) / YEAR_S, moved = new Map(differences(web, next, new Set(change.speciesId ? [change.speciesId] : [])).map(d => [d.speciesId, d]));
      for (const { record, densityPerKm2 } of next.species) { const d = moved.get(record.id), was = density.get(record.id) ?? 0; density.set(record.id, d ? was + (densityPerKm2 - was) * settledShare(d, sinceYr) : was); }
      web = next;
    }
    return { ...web, species: web.species.map(s => { const densityPerKm2 = density.get(s.record.id)!; return densityPerKm2 === s.densityPerKm2 ? s : { ...s, densityPerKm2, densityPerM2: densityPerKm2 / 1e6, biomassKgKm2: s.biomassKgKm2 * densityPerKm2 / s.densityPerKm2 }; }) };
  };
  const webAt = (dir: Dir3, date: Moment, cellM?: number) => at(dir, date, settled, cellM);
  const coverAt = (dir: Dir3, date: Moment, cellM?: number): Asked<PlaceWeb['cover']> => {
    const dryPlace = conditions.dryAt ? conditions.dryAt(dir, date, cellM) : conditions.at(dir, date, cellM);
    if (!dryPlace.ok) return dryPlace;
    const list = listAt(date), edits = editsFor(dir, past(date));
    const askBase = { world, list, barriers, ...edits };
    const { dry, wet, fresh } = dryPlace.value;
    if (dry && !wet && !fresh && needsWetForCover(askBase, barriers.regionAt(dir, false), dry.elevationM)) {
      const full = conditions.at(dir, date, cellM);
      return full.ok ? succeeded(coverAtPlace({ ...askBase, place: full.value })) : full;
    }
    return succeeded(coverAtPlace({ ...askBase, place: dryPlace.value }));
  };
  return succeeded({
    world, barriers, conditions, webAt, coverAt, fuelsAt: (dir, date) => fuelsAt(webAt, dir, date),
    regionLife(dir, date, sea) {
      const region = barriers.regionAt(dir, sea), list = listAt(date);
      return region && { stage: list.stage, why: list.stageWhy, ageGyr: list.ageGyr, clades: list.clades, kinds: list.ofRegion(region), region };
    },
    numbersAt: (dir, date, cellM) => at(dir, date, place => numbersNow(world, settled(place)), cellM),
    mindsAt: (dir, areaM2, areaKey, date, cellM) => at(dir, date, place => { const web = settled(place); return animalPopulationsForMinds(web, numbersNow(world, web), areaM2, world.worldSeed, areaKey); }, cellM),
    whatIfGone: (dir, date, ids, cellM) => at(dir, date, place => differences(solve(place, past(date)), solve(place, past(date), ids), new Set(ids)), cellM),
    factSheet: (id, dir, date, cellM) => at(dir, date, place => speciesFactSheet(world, listAt(date), barriers, settled(place), id), cellM),
    sums(cell, leafLevel, date) {
      const span = 2 ** Math.max(0, leafLevel - cell.level), level = cell.level + Math.log2(span), n = 2 ** level, webs: { web: PlaceWeb; areaM2: number }[] = [];
      for (let dj = 0; dj < span; dj++) for (let di = 0; di < span; di++) {
        const leaf = { face: cell.face, level, i: cell.i * span + di, j: cell.j * span + dj }, web = at(direction(cell.face, (2 * leaf.i + 1) / n - 1, (2 * leaf.j + 1) / n - 1), date, settled);
        if (!web.ok) return web;
        webs.push({ web: web.value, areaM2: cubeCellAreaM2(leaf, world.radiusM) });
      }
      return succeeded(sumsOver(webs));
    },
  });
}
