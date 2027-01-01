import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt, texelM } from '../../../../src/core/math/geometry/cube';
import { dot, scale } from '../../../../src/core/math/vec';
import { succeeded } from '../../../../src/core/result';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { GROUND_SIDE } from '../../../../src/engine/render/debug-picture/surface/sphere';
import type { GroundSamples } from '../../../../src/engine/render/matter/gives';
import { drawWaterTile } from '../../../../src/engine/render/waters/surface/mesh';
import { waterTile } from '../../../../src/engine/render/waters/tile';
import { figureRiseM } from '../../../../src/makers/land/planet-sites/land/ground/datum-radius';
import { globeOf, livingSheet } from '../../../../src/makers/land/planet-sites/living/ground/relief';
import { livingPlanet } from '../../../../src/makers/land/planet-sites/living/of-body';
import { wet } from '../../../../src/makers/land/planet-sites/wet';
import interiors from '../../../../src/makers/cosmos/interiors/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Plug } from '../../../../src/session/plug/contract';
import deep from '../../../../src/session/deep-field/plug';
import waters from '../../../../src/session/waters/plug';
import climate from '../../../../src/session/world-fields/climate/plug';
import weather from '../../../../src/session/world-fields/weather/plug';
import { placeKey } from '../../../../src/universe/address/place-key';
import { systemAt } from '../../../../src/universe/births/face';
import { NONE } from '../../../../src/universe/common';
import { makeSystem } from '../../../../src/universe/systems/make';
import { steps } from '../../../../src/universe/time/clock';
import { sayFault } from '../../../../src/session/plug/register';
import { valueOf } from '../../names/value';

const worlds = Array.from({ length: 40 }, (_, seed) => makeSystem({
  seed: seed + 1, mass: 1, age: 4.6, metals: 0, stars: 1, crowd: 8,
})).flatMap(system => {
  const body = system.bodies.find(candidate => candidate.make === 'sea' && wet(livingPlanet(system, candidate)));
  return body ? [{ system, body, seed: system.spec.seed }] : [];
}).slice(0, 3);

it('has three distinct generated wet worlds to check', () => {
  expect(new Set(worlds.map(({ seed }) => seed)).size).toBe(3);
});

it.each(worlds)('samples a generated waterline across sizes for system seed $seed', async ({ system, body }) => {
  const generated: Plug = {
    id: 'generated-system', name: 'Generated system', ticket: 'test',
    gives: { births: { open: async () => ({
      of: async ({ moment }) => succeeded(valueOf(systemAt(system.spec, moment, { datedSystem: system }))),
    }) } },
  };
  const take = facesFor([generated, deep, interiors, climate, weather, waters], { seed: 11, how: NONE })(waters);
  const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: body.id });
  const moment = steps(43_200);
  const giver = valueOf(await take('waters'));
  const opened = await giver.of({ address, moment });
  expect(opened.ok, !opened.ok ? sayFault(opened.error) : undefined).toBe(true);
  if (!opened.ok) return;
  const face = opened.value;
  const crust = valueOf(await valueOf(await take('crust')).of({ address, moment }));
  const surface = crust.surface;
  if (!surface?.planet) expect.fail('Read the dated ground used by the water face.');
  const { radiusM, planet: model } = surface;
  const coarseM = texelM(radiusM, 0) * CELLS / GROUND_SIDE;
  const level = Math.ceil(Math.log2(coarseM / 2));
  const cellM = texelM(radiusM, level) * CELLS / GROUND_SIDE;
  const i = 2 ** (level - 1), j = i;

  const shore = Array.from({ length: 6 }, (_, cubeFace) => {
    const directionAt = direction(cubeFace, 0, 0);
    return { cubeFace, directionAt, coarse: valueOf(face.at({ direction: directionAt, cellM: coarseM })) };
  }).find(({ coarse }) => coarse.bodyKind === 'sea' && coarse.depthM > 100);
  expect(shore).toBeDefined();
  if (!shore) return;

  const { cubeFace, directionAt, coarse } = shore;
  const fine = valueOf(face.at({ direction: directionAt, cellM }));
  expect(fine.surfacePresent).toBe(true);
  expect(fine.stillLevelM).toBe(coarse.stillLevelM);
  const floating = valueOf(face.floatAt!({
    id: 'hull', parts: [{ name: 'hull', massKg: 4200, halfEastM: 2.5, halfNorthM: 1.1, halfUpM: 0.75,
      offsetEastM: 0, offsetNorthM: 0, offsetUpM: 0 }],
  }, { direction: directionAt, cellM }));
  expect(floating.sampledSurfaceLevelM).toBe(fine.surfaceLevelM);

  const globe = globeOf(model, radiusM);
  const sheet = livingSheet({ planet: model, radiusM, globe }, cubeFace, level, i * CELLS, j * CELLS, CELLS + 1, CELLS + 1);
  const pointsM: GroundSamples['pointsM'][number][] = [];
  for (let y = 0; y <= CELLS; y += CELLS / GROUND_SIDE) for (let x = 0; x <= CELLS; x += CELLS / GROUND_SIDE) {
    const heightM = sheet.h[y * (CELLS + 1) + x]!;
    pointsM.push(scale(direction(cubeFace, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), radiusM + heightM));
  }
  const page: GroundSamples = { tile: { face: cubeFace, level, i, j }, radiusM, pointsM, names: [], shares: new Float32Array() };
  const mesh = valueOf(waterTile(page, face));
  const scene = new FlatScene();
  drawWaterTile(scene, 0, mesh, mesh.pointsM, 'surface');
  expect(scene.patches.count).toBeGreaterThan(0);
  const crest = mesh.pointsM[0]!;
  // source: session/waters/face.ts, the level of water is told over the figure of its world
  expect(dot(crest, directionAt) - radiusM - figureRiseM(surface.land?.datum, radiusM, directionAt)).toBeCloseTo(floating.sampledSurfaceLevelM - fine.wave.oscillationM, 6);
}, 120_000);
