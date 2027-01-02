import { expect, it } from 'vitest';
import { belowMaps } from '../../../../../src/kinds/land/planet/maps/below';
import { atOnce } from '../../../../../src/core/workers/steps';
import { crustCause, crustOf, crustSteps } from '../../../../../src/makers/land/planet-sites/living/crust';
import { historyOwed, historySteps, holdHistory, oldestMyr, plateHistory } from '../../../../../src/makers/land/planet-sites/living/crust-fields';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

it('solves no past in whoever reads a map, and holds the one that a hand made after a worker transfer', () => {
  const planet = { ...WORLDS.wet, tectonics: crustCause(WORLDS.wet) };
  const radiusM = 6.2e6;
  const crust = structuredClone(crustOf(planet, radiusM, 8, 16));
  const plates = belowMaps({ planet, radiusM, crust }).find(map => map.id === 'plates')!;
  const direction: [number, number, number] = [0, 0, 1];
  plates.read(direction);
  expect(plates.history!.agesMyr).toContain(430);
  expect(crust.ages.list).toEqual([]);
  expect(() => plates.history!.read(direction, 100)).toThrow('Ask for the past of the plates');
  const ask = historyOwed(crust)!, steps = historySteps(structuredClone(ask));
  let slices = 0, step = steps.next();
  for (; !step.done; step = steps.next()) slices++;
  expect(slices).toBeGreaterThan(80);
  holdHistory(plates.history!.crust, structuredClone(step.value));
  expect(historyOwed(crust)).toBe(undefined);
  expect(plates.history!.read(direction, 100)).toBeGreaterThanOrEqual(0);
  const frames = plateHistory(crust);
  expect(frames[0]!.ago).toBe(oldestMyr(crust));
  expect(frames.at(-1)!.ago).toBe(0);
});

it('can stop a crust in progress while a second world continues with its own plate state', () => {
  const planet = { ...WORLDS.wet, tectonics: crustCause(WORLDS.wet) };
  const work = crustSteps(planet, 6.2e6, 8, 16);
  const other = crustSteps(planet, 5.8e6, 8, 16);
  for (let i = 0; i < 80; i++) {
    expect(work.next().done).toBe(false);
    expect(other.next().done).toBe(false);
  }
  const stopped: Iterator<void> = other;
  expect(stopped.return?.().done).toBe(true);
  expect(other.next().done).toBe(true);
  const maps = atOnce(work);
  expect(maps).toEqual(crustOf(planet, 6.2e6, 8, 16));
});
