import { expect, it, vi } from 'vitest';
import { earthTrees } from '../../../../../src/makers/life/flora/growth/species/earth';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import type { Floor } from '../../../../../src/engine/simulate/life/census/ground/floor';

const floor = (meanWarmthC: number, wetness: number, under: number) => ({ under, yearPhase: 0.3, shore: false, salty: 0,
  face: { meanWarmthC, monthlyWarmthC: Array.from({ length: 12 }, (_, m) => meanWarmthC + 8 * Math.cos(m * Math.PI / 6)), monthlyRainMm: Array.from({ length: 12 }, () => 120 * wetness), wetness, soilShare: 1, slope: 0.1, lightShare: 1 } }) as unknown as Floor;

// source: OURS, what a hand answers that has loaded no more than the question needs
async function answers() {
  const { companyOf, HERBS } = await import('../../../../../src/makers/life/flora/sites/grown');
  const { herbEntries } = await import('../../../../../src/engine/simulate/life/census/ground/herbs');
  const { earthFloraBases } = await import('../../../../../src/makers/life/biospheres/bases/flora');
  const { listBaseBodyDesigns } = await import('../../../../../src/makers/life/creatures/growth/bases');
  const woods = [];
  for (let warm = -1; warm < 9; warm++) for (let wet = 0; wet < 8; wet++) for (const age of [0, 1, 2]) woods.push(companyOf({ warm, wet, age, flora: 7 }));
  const herbs = [-3, 6, 14, 24].flatMap(warm => [.2, .5, .9].map(wet => herbEntries(floor(warm, wet, .8), new Set())));
  return { HERBS, woods, herbs, bases: earthFloraBases(3, 5772), bodies: listBaseBodyDesigns().map(({ id }) => id) };
}

async function cells() {
  const { filmGround } = await import('../../../engine/simulate/life/film-ground');
  const [{ cellsRound, placeContext, settingsOf }, { fieldsWith, groundOfCell }, { tree }, { herb }] = await Promise.all([import('../../../../../src/engine/run/things/place'),
    import('../../../../../src/engine/run/fields/near'), import('../../../../../src/kinds/life/tree/world'), import('../../../../../src/kinds/life/herb/world')]);
  const { ground } = filmGround(), grown: string[] = [];
  const kinds: readonly AnyKind[] = [tree, herb];
  for (const kind of kinds) for (const [layer, { cellM, reachM }] of kind.place!.layers.entries()) {
    const cell = { ...cellsRound(ground, cellM, Math.min(reachM, cellM))[0]!, layer };
    grown.push(JSON.stringify([...kind.place!.items(placeContext(kind, cell, ground, fieldsWith([kind], groundOfCell(ground.land!, ground.radiusM, cell)), settingsOf(kind)), cell)]));
  }
  return grown;
}

async function everyPlant() {
  await import('../../../../../src/makers/life/flora/growth/ages');
  await import('../../../../../src/makers/life/flora/forest/elsewhere');
  const { PLACES } = await import('../../../../../src/makers/life/flora/forest/more-places');
  await import('../../../../../src/makers/life/flora/forest/more');
  for (const open of Object.values(PLACES)) open();
  const { WORLDS, people } = await import('../../../../../src/makers/life/alien/earth/worlds');
  for (const world of Object.values(WORLDS)) people(world);
  await import('../../../../../src/makers/life/alien/sites/vesper');
}

it('chooses the same plants in a hand that has loaded nothing else and in one that has opened every kind of plant', async () => {
  vi.resetModules();
  const alone = await answers();
  vi.resetModules();
  await everyPlant();
  const { SPECIES } = await import('../../../../../src/makers/life/flora/growth/species'), { WANTS } = await import('../../../../../src/makers/life/flora/places/place');
  expect(Object.keys(SPECIES).length).toBeGreaterThan(earthTrees.length + 40);
  const all = await answers();
  expect(Object.keys(WANTS).length).toBeGreaterThan(all.HERBS.length + 5);
  expect(all).toEqual(alone);
  expect(alone.woods.some(({ kinds }) => kinds.length > 2)).toBe(true);
}, 120_000);

it('grows the same trees and herbs in the same cells, to the bit', async () => {
  vi.resetModules();
  const alone = await cells();
  vi.resetModules();
  await everyPlant();
  expect(await cells()).toEqual(alone);
  console.log('cells', alone.length, 'of', alone.map(text => text.length).join(' '), 'letters');
  expect(Math.max(...alone.map(text => text.length))).toBeGreaterThan(1000);
}, 400_000);
