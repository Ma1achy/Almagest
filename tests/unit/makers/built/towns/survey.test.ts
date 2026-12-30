import { expect, it } from 'vitest';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { failed, succeeded } from '../../../../../src/core/result';
import { buildRegionGrid, buildTownAt, deriveWorldPeople, evaluateCivilisationAt, momentAtElapsedYears,
  planRegionSettlements, type TownPlot } from '../../../../../src/makers/built/settlements';
import { footprintOf } from '../../../../../src/makers/built/towns/buildings/footprint';
import { makeHouse } from '../../../../../src/makers/built/towns/buildings/house';
import { valueOf } from '../../../names/value';
import { EARTH } from '../settlements/civilisation-worlds';
import { plainGround } from '../settlements/settlement-ground';

const record = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, {
  forcePresent: true, originMoment: 0n, development: { choosesToStay: false },
})!;
const grid = buildRegionGrid(plainGround(), 17, { size: 32 });
const moment = momentAtElapsedYears(0n, record.plan.steps.steam.firstReachedYears! + 150);
const snapshot = evaluateCivilisationAt(record, moment);
const site = planRegionSettlements(grid, record, snapshot, 'test/region', 17).sites[0]!;
const town = buildTownAt(site, grid, record, snapshot);

function make(plot: TownPlot, design: string, years?: number) {
  const survey = valueOf(footprintOf(plot));
  const ground = { ...survey, undersideM: 0, heightAt: () => succeeded(survey.frame.originM[2]) };
  return makeHouse({
    seed: 17, plot: { ...plot, building: { ...plot.building, architectureWayId: design } },
    body: record.baseRecord.body, gravityMS2: EARTH.gravityMs2, wet: 0.7, built: 0n, ground,
    moment: years === undefined ? moment : momentAtElapsedYears(moment, years),
    abandoned: years === undefined ? undefined : moment,
  }, { stuff: ({ id }) => {
    const answer = stuffById(id);
    return answer.ok ? answer : failed({ kind: 'part-not-in-yet', what: id });
  } });
}

it('gives each surveyed lot a building even when only the outside is known', () => {
  const faults = new Map<string, number>();
  for (const plot of town.plots) {
    const read = make(plot, 'red-court');
    if (!read.ok) {
      const key = JSON.stringify(read.error);
      faults.set(key, (faults.get(key) ?? 0) + 1);
    }
  }
  expect(town.plots.length).toBeGreaterThan(100);
  expect([...faults]).toEqual([]);
});

it.each(['sacred', 'rule-hall', 'market', 'dead', 'work-factory', 'home-shop', 'home-block'] as const)(
  'raises the %s structure on the measured frontage at two scales', use => {
    const plot = { ...town.plots[0]!, use };
    const read = valueOf(make(plot, 'stair-lime'));
    const survey = valueOf(footprintOf(plot));
    expect(read.kind.w).toBeCloseTo(survey.widthM);
    expect(read.kind.d).toBeCloseTo(survey.depthM);
    for (const cellM of [1, 0.1]) {
      const mesh = valueOf(read.building.at({ direction: [0, 0, 1], cellM }));
      expect(mesh.meshes.length).toBeGreaterThan(0);
      for (const part of mesh.meshes) {
        expect(Array.from(part.p).every(Number.isFinite)).toBe(true);
        expect(Array.from(part.m).every(i => !!mesh.materials[i])).toBe(true);
      }
    }
  });

it('dates the first permanent frontage from settlement and joins only adjacent walls', () => {
  expect(town.foundedYear + town.townAgeYears).toBeCloseTo(snapshot.elapsedYears);
  const pair = town.plots.find(plot => plot.building.party?.[1]);
  expect(pair).toBeDefined();
  const right = pair!.building.footprint[1]!;
  const other = town.plots.find(plot => {
    const left = plot.building.footprint[0]!;
    return Math.hypot(left[0] - right[0], left[1] - right[1]) < 0.001 && plot.building.party?.[0];
  });
  expect(other).toBeDefined();
  expect(town.plots[0]!.building.party).toEqual([false, false]);
  const bare = buildTownAt(site, { ...grid, unknown: [], woodWorth: grid.woodWorth.map(() => 0) }, record, snapshot);
  expect(bare.plots.every(plot => plot.building.timber === 0)).toBe(true);
});

it('raises a separate tower over the surveyed side footprint, leaving its nave in place', () => {
  const sacred = town.plots.find(plot => plot.use === 'sacred')!;
  const survey = valueOf(footprintOf(sacred));
  const read = valueOf(make(sacred, 'stair-lime'));
  expect(sacred.building.secondaryFootprints).toHaveLength(1);
  expect(read.kind.wings).toHaveLength(2);
  expect(read.kind.wings[1]!.at[0]).toBeLessThan(0);
  expect(read.kind.w).toBeCloseTo(survey.widthM);
  expect(read.kind.d).toBeCloseTo(survey.depthM);
});

it('puts rubble from the same lost walls on the surrounding ground', () => {
  const home = town.plots.find(plot => plot.use === 'home')!;
  const standing = valueOf(make(home, 'stair-lime'));
  const old = valueOf(make(home, 'stair-lime', 1000));
  expect(old.building.seed).toBe(standing.building.seed);
  expect(old.building.losses.cover).toBeGreaterThan(0);
  expect(old.building.fallenStones).toBeGreaterThan(0);
  expect(standing.building.fallenStones).toBe(0);
  const mesh = valueOf(old.building.at({ direction: [0, 0, 1], cellM: 0.1 }));
  expect(mesh.meshes.length).toBeGreaterThan(0);
});

it('uses only clear ground behind the occupied workshop for carts, logs and washing', () => {
  const base = town.plots[0]!;
  const plot: TownPlot = {
    ...base, ring: [[0, 0], [10, 0], [10, 24], [0, 24]], residents: 4, workers: 2, use: 'home-shop',
    building: { ...base.building, cart: true, timber: 0.8, footprint: [[0, 0], [9, 0], [9, 7], [0, 7]],
      secondaryFootprints: [[[0, 7], [4, 7], [4, 12], [0, 12]]] },
  };
  const { building } = valueOf(make(plot, 'stair-lime'));
  expect(building.yard!.line![0][1]).toBeGreaterThan(12);
  expect(building.yard!.cart![1]).toBeGreaterThan(12);
  const shed = building.yard!.shed!;
  expect(shed.atM[1]).toBeGreaterThan(building.yard!.cart![1]);
  expect(shed.atM[1] + shed.depthM).toBeLessThan(building.yard!.wall[0][1]);
  const yardMesh = valueOf(building.at({ direction: [0, 0, 1], cellM: 0.2 }));
  expect(yardMesh.meshes.some(({ p, corners }) => {
    for (let i = 0; i < corners * 3; i += 3) {
      if (p[i + 1]! >= shed.atM[1] && p[i + 2]! > shed.atM[2] + 2) return true;
    }
    return false;
  })).toBe(true);
  expect(shed.bottomM).toBeLessThan(shed.atM[2]);
  const without = valueOf(make({ ...plot, building: { ...plot.building, timber: 0 } }, 'stair-lime'));
  expect(without.building.yard!.shed).toBeUndefined();
  expect(building.yard!.logs![1]).toBeLessThan(24);
  expect(valueOf(building.at({ direction: [0, 0, 1], cellM: 0.2 })).meshes.length).toBeGreaterThan(0);
  expect(valueOf(make(plot, 'stair-lime', 100)).building.yard).toBeUndefined();
  const narrow = { ...plot, ring: [[0, 0], [10, 0], [10, 13], [0, 13]] as const };
  expect(valueOf(make(narrow, 'stair-lime')).building.yard).toBeUndefined();
});
