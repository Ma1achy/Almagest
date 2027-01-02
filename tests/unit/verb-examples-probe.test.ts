import { expect, it } from 'vitest';
import { askBare } from '../../src/ui/agent/serve.dev';
import { defaultCamera } from '../../src/engine/render/camera/flight/state';
import { sessionFor } from './engine/render/frame/session';
import minds from '../../src/engine/simulate/minds/plug';
import { wordsOf } from '../../src/ui/verbs.mjs';
import { atPlace } from '../../src/engine/run/fields/addressed';
import groundPlug from '../../src/kinds/land/planet/plug';
import { scale, unit } from '../../src/core/math/vec';
import { attemptAsync } from '../../src/core/result';
import type { MindsSummary } from '../../src/makers/life/biospheres/minds';
import { valueOf } from './names/value';

const address = '10/35/-9/-16/0>9/0/1/1/69>A1';
const direction = unit([-0.514496, 0.514496, -0.685994]);
const session = sessionFor(1, defaultCamera());

const ask = (words: string[]) => askBare(session, words);

it.each([8, 5000])('reports landforms or their named coverage gap at %i m', async cellM => {
  const words = ['landforms', address, ...direction.map(String), String(cellM)];
  const reading = await attemptAsync(() => ask(words), cause => ({ kind: 'landforms-verb', cause }));
  if (reading.ok) {
    expect(reading.value.value).toEqual(expect.arrayContaining([expect.objectContaining({ id: expect.any(String), why: expect.any(String) })]));
  } else {
    expect(reading.error.cause).toMatchObject({ status: 2, message: expect.stringMatching(/^Not in yet: landforms on \w+/) });
  }
}, 120_000);

it('finds the ground with the laser at the woodland fixture', async () => {
  const faces = await session.faces();
  const ground = valueOf(await atPlace(faces.take(groundPlug), 'ground', { address, moment: 0n }));
  const { reliefM, figureRiseM } = valueOf(ground.at({ direction, cellM: 1 }));
  const origin = scale(direction, ground.radiusM + figureRiseM + reliefM + 10);
  const reply = await ask(['sense', 'laser', address, ...origin.map(String), ...scale(direction, -1).map(String), '100', '1', '10']);
  expect(reply.value).toMatchObject({ what: 'ground', unit: 'm', value: expect.any(Number) });
}, 120_000);

it('finds a placed thing at the woodland fixture', async () => {
  for (const radius of [8, 4, 2, 1]) {
    const { value } = await ask(['things', address, ...direction.map(String), String(radius), '0.1', '8']);
    if (Array.isArray(value) && value.length) {
      expect(value).toEqual(expect.arrayContaining([expect.objectContaining({ address: expect.any(String), kind: expect.any(String) })]));
      return;
    }
  }
  expect.fail('The woodland fixture had no placed things');
}, 120_000);

it('reads the animal census and whether a pose can stand there', async () => {
  const census = await ask(wordsOf(minds.verbs[0]!.example));
  expect(census.value).toMatchObject({ populations: expect.any(Array) });
  const { populations } = census.value as MindsSummary;
  const species = populations[0]?.speciesId ?? 'base:earth:fauna:steppe-horse';
  const words = ['poses', 'stand', species, '1', '0.55', ...direction.map(String), '1', '--address', address];
  const pose = await attemptAsync(() => ask(words), cause => ({ kind: 'standing-pose-verb', cause }));
  if (pose.ok) {
    expect(pose.value.value).toMatchObject({ frame: { originM: expect.any(Array), axes: expect.any(Array) } });
  } else {
    // source: src/engine/simulate/creatures/face.ts, a kind that no drawn body is near to says so by its name
    const gaps = [`There is no solid ground within reach of the foot at ${address}`, `Not in yet: a body near ${species}`];
    expect(pose.error.cause).toMatchObject({ status: 2 });
    expect(gaps).toContain((pose.error.cause as Error).message);
  }
}, 120_000);
