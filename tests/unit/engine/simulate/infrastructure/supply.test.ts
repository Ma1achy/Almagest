import { describe, it, expect } from 'vitest';
import { sampleCauses, peopleOf, yearOf, townOf, LAND, spaceFor } from './town';
import { type WorldPeopleRecord, evaluateCivilisationAt, momentAtElapsedYears, buildWorldCivilisation } from '../../../../../src/makers/built/settlements';
import { EARTH_GIVES } from '../../../makers/built/settlements/civilisation-worlds';
import { buildWorldInfrastructure } from '../../../../../src/makers/built/infrastructure';

describe('one chain from a people to what stands', () => {
  const causes = sampleCauses(5150);
  const whole = peopleOf(causes);
  const late = yearOf(whole, 'orbit') + 60;
  const works = (town: ReturnType<typeof townOf>) => town.nets.flatMap(n => [...n.nodes, ...n.links]);
  const has = (town: ReturnType<typeof townOf>, subkind: string) => works(town).some(w => w.subkind === subkind);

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
    for (const node of nodes) expect(standing.has(node.id.slice(node.id.lastIndexOf('/') + 1)), node.id).toBe(true);

    const gathered = works.swarmShells.reduce((sum, shell) => sum + shell.activePowerW, 0);
    expect(gathered).toBeGreaterThan(0);
    const swarm = inSpace.nets.find(n => n.kind === 'power')!.nodes.find(n => n.id.endsWith('stellar-swarm'))!;
    expect(swarm.capacity).toBeCloseTo(gathered / 1000, -3);
  });
});
