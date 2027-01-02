import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import settlementPlug from '../../../../../src/makers/built/settlements/plug';
import { firstField } from '../../../../../src/engine/simulate/farmland/face';
import { atPlace } from '../../../../../src/engine/run/fields/addressed';
import { momentAtElapsedYears } from '../../../../../src/makers/built/settlements/units';
import { buildTownByAddress, localToSphereDir } from '../../../../../src/makers/built/settlements/world';
import { valueOf } from '../../../names/value';
import { findPlaces } from '../../../../../src/search/find/verb';
import { NONE } from '../../../../../src/universe/common';
import { formerTownAt } from '../../../../../src/makers/built/settlements/ruin';
import { picturePath } from '../../../helpers/picture-path';
import { drawing } from './drawing';
import { settlementReaders } from './catalogue';

type StageKind = 'camp' | 'village' | 'industrial' | 'ruin';

async function inspectStage(kind: StageKind) {
  const started = Date.now();
  const seed = Number(process.env.TOWN_SEED);
  const address = process.env.TOWN_STREET!;
  const take = settlementReaders(seed, 1);
  const record = valueOf(await atPlace(take, 'native-peoples', { address, moment: 0n }));
  const start = record.originMoment;
  const elapsed = kind === 'camp'
    ? 0
    : kind === 'village'
      ? record.milestones.find(m => m.id === 'farming')!.elapsedYears + 100
      : kind === 'industrial'
        ? record.milestones.find(m => m.id === 'steam-industry' || m.id === 'electricity-radio')!.elapsedYears + 100
        : record.fall.years + 1;
  const moment = momentAtElapsedYears(start, elapsed);
  const tPeople = Date.now();
  const read = await atPlace(take, 'peoples', { address, moment });
  if (!read.ok) console.log(read.error);
  const people = valueOf(read);
  expect(people.people.originMoment).toBe(start);
  const tWorld = Date.now();
  const plan = await people.world!();
  if (!plan.ok) console.log(plan.error);
  const world = valueOf(plan);
  const worldMs = Date.now() - tWorld;
  const sites = world.regions.flatMap(r => r.settlements.sites).sort((a, b) => b.populationCount - a.populationCount);
  const ruin = world.regions.flatMap(r => r.settlements.ruins)[0];
  const { stage, development } = world.snapshot;
  const powered = development.active.has('steam') || development.active.has('electric');
  const site = ruin
    ? ruin.formerSite
    : sites.find(s => (powered && s.tier === 'city' ? 'industrial' : s.tier) === kind)!;
  expect(site).toBeDefined();
  const region = world.regions.find(r => ruin ? r.settlements.ruins.includes(ruin) : r.settlements.sites.includes(site))!;
  const town = ruin ? formerTownAt(world, ruin.address)!.town : buildTownByAddress(world, site.address)!;
  const wellDepthM = region.grid.wellDepthM[site.cellIndex]!;
  const command = await settlementPlug.verbs[0].answer({ take, seed, how: { ...NONE, peoples: 1 },
    flags: { address, ticks: String(moment) }, moment: 0n, args: ['town', site.address], address: null });
  expect(command).toMatchObject({ ok: true, value: { data: { address: site.address, moment: String(moment),
    heads: ruin ? 0 : site.populationCount, wellDepthM, streets: ruin ? 0 : town.streets.length } } });
  const former = region.formerRoutes;
  const served = (route: { fromAddress: string; toAddress: string }) =>
    route.fromAddress === site.address || route.toAddress === site.address;
  const roads = region.routes.routes.filter(served);
  const formerRoads = former?.routes.filter(served).map(route => route.kind);
  const missingRoads = former?.missing.filter(served);
  if (ruin) {
    expect(command).toMatchObject({ value: { data: { formerTown: {
      streets: town.streets.length, roads: formerRoads, missingRoads,
    } } } });
  } else {
    expect(command).toMatchObject({ value: { data: { roads, plan: {
      camp: town.camp,
      plots: town.plots.map(({ building }) => ({ building: building.id, secondaryFootprintsM: building.secondaryFootprints })),
    } } } });
  }
  const totalRoads = world.regions.reduce((sum, r) => sum + r.routes.routes.length, 0);
  const totalMissing = world.regions.reduce((sum, r) => sum + r.routes.missing.length, 0);
  console.log(JSON.stringify({ kind, address: site.address, stage, ticks: String(moment),
    heads: ruin ? 0 : site.populationCount, localFoodHeads: ruin ? 0 : site.localFoodCapacityHeads,
    waterDistanceM: region.grid.distToFreshWaterM[site.cellIndex], wellDepthM,
    streets: ruin ? 0 : town.streets.length, formerStreets: ruin && town.streets.length,
    direction: localToSphereDir(region.centreDir, ...site.centre, world.causes.radiusM),
    roads: roads.map(road => road.kind), regionalRoutes: region.routes.routes.length, totalRoads, totalMissing,
    formerLinks: ruin?.formerSite.approaches?.length, formerRoads, formerGap: missingRoads?.[0]?.why,
    gap: region.routes.missing[0]?.why, reason: ruin?.why ?? site.why,
    plots: town.plots.length, workshops: town.plots.filter(p => p.use.startsWith('work-')).length,
    ms: { total: Date.now() - started, native: tPeople - started, peoples: tWorld - tPeople, world: worldMs } }));
  expect(site.populationCount + site.ruralPopulationCount).toBeLessThanOrEqual(site.localFoodCapacityHeads);
  if (town.camp) {
    expect(town.plots).toHaveLength(0);
    expect(town.streets).toHaveLength(0);
    expect(town.totalResidents).toBe(site.populationCount);
  }
  if (town.plots.length) {
    const first = town.plots[0]!.building.id;
    const read = await atPlace(take, 'buildings', { address: first, moment });
    expect(read, JSON.stringify(read.ok ? first : read.error)).toMatchObject({ ok: true });
    const building = valueOf(read);
    const mesh = valueOf(building.at({ direction: [...region.centreDir], cellM: 0.25 }));
    const triangles = mesh.meshes.reduce((sum, part) => sum + part.triangles, 0);
    expect(triangles).toBeGreaterThan(0);
    expect(building.stage).toBe(ruin ? 'ruin' : 'use');
    if (ruin) {
      expect(building.abandonedYears).toBeCloseTo(1);
      expect(building.regrowth).toBeDefined();
      expect(building.plot).toEqual(town.plots[0]);
      expect(building.abandoned).toBe(String(momentAtElapsedYears(start, record.fall.years)));
    }
    console.log(JSON.stringify({ first, design: building.design, stage: building.stage, triangles, built: building.built,
      placement: building.placement, abandonedYears: building.abandonedYears, losses: building.losses, fallenStones: building.fallenStones, regrowth: building.regrowth }));
  }
  if (kind === 'industrial') {
    console.log(JSON.stringify({ harbours: sites.filter(s => s.isHarbour).map(s => ({
      address: s.address, berths: s.quay?.berths.length, frontM: s.quay?.frontM,
    })) }));
    expect(town.streets.length).toBeGreaterThan(0);
    expect(town.works.some(work => work.kind === 'well-house' && work.wellDepthM === wellDepthM)).toBe(true);
    const well = town.works.find(work => work.kind === 'well-house')!;
    const work = valueOf(await atPlace(take, 'town-works', { address: well.id, moment }));
    expect(work.work).toEqual(well);
    expect(work.occupied).toBe(true);
    const laid = valueOf(work.at({ direction: [...region.centreDir], cellM: 0.1 }));
    const triangles = laid.meshes.reduce((sum, part) => sum + part.triangles, 0);
    expect(triangles).toBeGreaterThan(0);
    console.log(JSON.stringify({ well: well.id, triangles, built: work.built, placement: work.placement }));
    const types = new Map<string, number>();
    const faults = new Map<string, number>();
    const interior = new Map<string, number>();
    let outside = 0, yards = 0;
    for (const plot of town.plots) {
      const answer = await atPlace(take, 'buildings', { address: plot.building.id, moment });
      if (!answer.ok) {
        const key = JSON.stringify(answer.error);
        faults.set(key, (faults.get(key) ?? 0) + 1);
        continue;
      }
      expect(answer.value.plot).toBe(plot);
      const fault = answer.value.interiorFault;
      if (fault) {
        const key = fault.kind === 'outside-law' ? fault.law : fault.kind;
        interior.set(key, (interior.get(key) ?? 0) + 1);
      }
      if (!answer.value.rooms.length) outside++;
      if (answer.value.yard) yards++;
      if (!types.has(plot.use)) {
        const mesh = valueOf(answer.value.at({ direction: [...region.centreDir], cellM: 0.25 }));
        expect(mesh.meshes.some(part => part.triangles > 0)).toBe(true);
      }
      types.set(plot.use, (types.get(plot.use) ?? 0) + 1);
    }
    console.log(JSON.stringify({ types: [...types], outside, interior: [...interior], yards, faults: [...faults].slice(0, 10) }));
    expect([...faults]).toEqual([]);
    const svg = drawing(town);
    expect(svg).toContain('<polyline');
    const path = picturePath('town.svg');
    if (path) writeFileSync(path, svg);
    const found = valueOf(await findPlaces({ take, args: ['people', address], address: null, moment, seed, how: { ...NONE, peoples: 1 }, flags: {} }));
    expect(found.matches.map(match => match.address)).toEqual([address]);
    const field = await firstField(take, { address, moment });
    console.log(JSON.stringify({ field }));
    expect(valueOf(field).field.planAreaM2).toBeGreaterThan(0);
    const networks = valueOf(await atPlace(take, 'networks', { address, moment }));
    const shops = await networks.workshops!();
    const workshop = shops.find(shop => shop.town === site.address && shop.supply.ok);
    const vehicles = networks.vehicleWorks!();
    console.log(JSON.stringify({
      workshop,
      vehicles: vehicles.ok
        ? { ok: true, stations: vehicles.value.stations.length, corridors: vehicles.value.corridors.length, commissions: vehicles.value.commissions.length, freight: vehicles.value.freight.length, sampleCommission: vehicles.value.commissions[0] }
        : vehicles,
    }, (_, v) => typeof v === 'bigint' ? String(v) : v));
    expect(workshop).toBeDefined();
    expect(vehicles.ok).toBe(true);
  }
}

describe.runIf(process.env.TOWN_STREET)('settlement history', () => {
  it('camp', () => inspectStage('camp'), 600000);
  it('village', () => inspectStage('village'), 600000);
  it('industrial', () => inspectStage('industrial'), 600000);
  it('ruin', () => inspectStage('ruin'), 600000);
});
