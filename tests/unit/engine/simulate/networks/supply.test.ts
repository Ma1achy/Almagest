import { succeeded } from '../../../../../src/core/result';
import { finishSurvey, readRegionGrid } from '../../../../../src/makers/built/settlements/siting/terrain';
import { describe, it, expect } from 'vitest';
import { sampleCauses, peopleOf, yearOf, townOf, LAND, spaceFor } from './town';
import { type WorldPeopleRecord, evaluateCivilisationAt, momentAtElapsedYears, buildWorldCivilisation } from '../../../../../src/makers/built/settlements';
import { EARTH_GIVES } from '../../../makers/built/settlements/civilisation-worlds';
import { buildWorldInfrastructure, infrastructureByTown, polylineLengthM } from '../../../../../src/makers/built/networks';

describe('one chain from a people to what stands', () => {
  const causes = sampleCauses(5150);
  const whole = peopleOf(causes);
  const late = yearOf(whole, 'orbit') + 60;
  const works = (town: ReturnType<typeof townOf>) => town.nets.flatMap(n => [...n.nodes, ...n.links]);
  const has = (town: ReturnType<typeof townOf>, subkind: string) => works(town).some(w => w.subkind === subkind);

  it('builds no water network for a mobile camp and no surface intake or wheel on a well alone', () => {
    const grid = finishSurvey(readRegionGrid<never>(() => succeeded({
      sea: false, depthM: 0, freshWater: false, wellDepthM: 8, elevationM: 40, temperatureK: 285, rainMYr: 1, fertility: 0.85,
    }), 5150, { size: 32 }));
    if (!grid.ok) throw new Error('Expected the surveyed well');
    expect(townOf(whole, 0, grid.value).nets).toHaveLength(0);
    const town = townOf(whole, yearOf(whole, 'steam') + 100, grid.value);
    const water = town.nets.find(network => network.kind === 'water')!;
    expect(water.nodes.filter(n => n.role === 'source').map(n => n.subkind)).toEqual(['well']);
    expect(water.nodes.find(n => n.subkind === 'pump-house')!.elevationM).toBe(32);
    expect(water.reasons.join(' ')).toContain('yield is not in yet');
    expect(town.nets.find(network => network.kind === 'power')!.nodes.some(n => n.role === 'source' && n.subkind === 'water-mill')).toBe(false);
    const river = townOf(whole, late);
    expect(river.nets.find(n => n.kind === 'water')!.nodes.some(n => n.subkind === 'well')).toBe(false);
  });

  it('measures the bends in a surveyed link at either scale', () => {
    expect(polylineLengthM([[0, 0], [3, 4], [3, 9]])).toBe(10);
  });

  it('dates every work by the year the people reached what it needs', () => {
    const town = townOf(whole, late);
    const founded = town.site.foundedYear;
    const needs: Readonly<Record<string, number>> = {
      aqueduct: whole.plan.citiesYears!,
      dam: whole.plan.citiesYears!,
      'power-station': yearOf(whole, 'steam'),
      'water-tower': yearOf(whole, 'steam'),
      wire: yearOf(whole, 'electric'),
      substation: yearOf(whole, 'electric'),
    };
    for (const [subkind, since] of Object.entries(needs)) {
      const built = works(town).filter(w => w.subkind === subkind && !w.id.includes('pump'));
      expect(built.length, subkind).toBeGreaterThan(0);
      for (const work of built) expect(work.builtYear + founded, work.id).toBeGreaterThanOrEqual(Math.floor(since));
    }
    const before = townOf(whole, yearOf(whole, 'steam') - 20);
    expect(has(before, 'water-tower')).toBe(false);
    expect(has(before, 'wire')).toBe(false);
  });

  it('follows what the world gives: without ore nothing of metal stands at the same date', () => {
    const poor = peopleOf({ ...causes, oreRichness: 0 });
    expect(poor.plan.steps.electric.possible).toBe(false);
    const town = townOf(poor, late);
    for (const subkind of ['power-station', 'wire', 'substation', 'radio-mast', 'water-tower']) expect(has(town, subkind), subkind).toBe(false);
  });

  it('keeps nothing that a people who had ended would have reached later', () => {
    const early: WorldPeopleRecord = { ...whole, fall: { years: yearOf(whole, 'steam') - 100, cause: 'test' } };
    const town = townOf(early, late, undefined, early.fall.years - 50);
    for (const subkind of ['power-station', 'wire', 'water-tower']) expect(has(town, subkind), subkind).toBe(false);
    expect(has(town, 'aqueduct')).toBe(true);
  });

  it('burns no fuel for power where the coal is spent or never was', () => {
    const noCoal = peopleOf({ ...causes, woodShare: 0.55, gives: { ...EARTH_GIVES, fossilFuelJ: 0 } });
    const spent = peopleOf({ ...causes, gives: { ...EARTH_GIVES, fossilFuelJ: 1e18 } });
    for (const record of [noCoal, spent]) {
      const town = townOf(record, yearOf(record, 'electric') + 900);
      const burns = record === noCoal;
      expect(has(town, 'coal-oil-works')).toBe(false);
      expect(town.nets.find(n => n.kind === 'power')!.nodes.some(n => n.subkind === 'power-station')).toBe(burns);
    }
  });

  it('reads the level and never writes it', () => {
    const record = peopleOf(causes);
    const snap = evaluateCivilisationAt(record, momentAtElapsedYears(0n, late));
    const kept = JSON.stringify([record.plan, record.fall, snap.craft, snap.kardashev, snap.reachedMilestones], (_, v) => typeof v === 'bigint' ? String(v) : v);
    townOf(record, late);
    expect(JSON.stringify([record.plan, record.fall, snap.craft, snap.kardashev, snap.reachedMilestones], (_, v) => typeof v === 'bigint' ? String(v) : v)).toBe(kept);
  });

  it('yields before solving each town and keeps the same network totals', () => {
    const civ = buildWorldCivilisation(causes, { peoplesRarity: 1 }, momentAtElapsedYears(0n, late),
      { forcePresent: true, originMoment: 0n }, { ...LAND, regionCount: 1, gridSize: 32 })!;
    const region = civ.regions[0]!;
    const site = region.settlements.sites[0]!;
    const centre = region.grid.pointM(site.cellIndex);
    expect(region.grid.elevationAtM(...centre)).toBeCloseTo(region.grid.elevationM[site.cellIndex]!);
    expect(region.grid.drainsTo(centre, centre, 1)).toBe(true);
    const towns = infrastructureByTown(civ, 1);
    let steps = 0;
    let next = towns.next();
    while (!next.done) {
      steps++;
      next = towns.next();
    }
    expect(steps).toBeGreaterThan(0);
    expect(steps).toBe(civ.regions[0]!.settlements.sites.length);
    const whole = buildWorldInfrastructure(civ, 1);
    if (!next.value.ok || !whole.ok) throw new Error('Expected dated infrastructure');
    expect(next.value.value.regions[0]!.towns[0]!.town).toEqual(region.town(site));
    expect(next.value.value.totalTownDeliveredByKind).toEqual(whole.value.totalTownDeliveredByKind);
  });

  it('nets the works that space-works made, and makes none of its own', () => {
    const at = (years: number, given: boolean) => {
      const moment = momentAtElapsedYears(0n, years);
      const civ = buildWorldCivilisation(causes, { peoplesRarity: 1 }, moment, { forcePresent: true, originMoment: 0n }, { ...LAND, regionCount: 1, gridSize: 32 })!;
      const space = spaceFor(civ.record, moment);
      const built = buildWorldInfrastructure(civ, 1, given ? { space } : {});
      if (!built.ok) throw new Error('expected infrastructure');
      return { record: civ.record, works: space.works, system: built.value.system };
    };
    const { record } = at(0, false);
    const years = yearOf(record, 'system') + 600;
    expect(at(years, false).system.nets).toEqual([]);
    expect(at(years, false).system.why).toContain('not in yet');
    expect(at(yearOf(record, 'orbit') - 10, true).system.nets).toEqual([]);

    const { works, system: inSpace } = at(years, true);
    const standing = new Set([...works.stations.map(s => s.record.id), ...works.groundSlots.map(s => s.id), ...works.greatWorks.map(g => g.record.id)]);
    const nodes = inSpace.nets.flatMap(n => n.nodes);
    expect(nodes.length).toBeGreaterThan(5);
    for (const net of inSpace.nets) for (const node of net.nodes) {
      expect(node.id.startsWith(net.id + '/')).toBe(true);
      expect(standing.has(node.id.slice(net.id.length + 1)), node.id).toBe(true);
    }

    const gathered = works.swarmShells.reduce((sum, shell) => sum + shell.activePowerW, 0);
    expect(gathered).toBeGreaterThan(0);
    const swarm = inSpace.nets.find(n => n.kind === 'power')!.nodes.find(n => n.id.endsWith('stellar-swarm'))!;
    expect(swarm.capacity).toBeCloseTo(gathered / 1000, -3);
  });
});
