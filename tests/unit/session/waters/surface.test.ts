import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt, texelM } from '../../../../src/core/math/geometry/cube';
import { len, scale, type Vector3 } from '../../../../src/core/math/vec';
import { childFrame, positionAt, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { GROUND_SIDE } from '../../../../src/engine/render/debug-picture/surface/sphere';
import type { WorldAsk } from '../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../src/engine/render/level/world';
import type { GroundSamples } from '../../../../src/engine/render/matter/gives';
import { drawWaterTile, enteringLightNmgy } from '../../../../src/engine/render/waters/surface/mesh';
import { lowerWater } from '../../../../src/engine/render/waters/underlay';
import { Underlay } from '../../../../src/kinds/land/planet/land/ground/under';
import { waterTile } from '../../../../src/engine/render/waters/tile';
import { openWaters } from '../../../../src/makers/land/waters/face';
import { waterLightAt } from '../../../../src/makers/land/waters/light/incident';
import { fresnelMirrorShare } from '../../../../src/makers/land/waters/light/optics';
import type { Waters } from '../../../../src/makers/land/waters/gives';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Plug } from '../../../../src/session/plug/contract';
import { viewNamed } from '../../../../src/session/plug/register';
import plug from '../../../../src/session/waters/plug';
import type { PlaceAsked } from '../../../../src/universe/address/faces';
import { placeKey, type TileAt } from '../../../../src/universe/address/place-key';
import { NONE } from '../../../../src/universe/common';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { valueOf } from '../../names/value';

const radiusM = 6_000_000;
const bathymetry = -100;
const tile: TileAt = { face: 0, level: 8, i: 128, j: 128 };
const keys = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] as const };
const bodyPlace = (body: string) => ({ ...keys, star: [...keys.star] as [number, number, number, number, number], body });
const camera = defaultCamera();
const frames = flightFrames(1);
const at = positionAt(universeFrame(), [0, 0, 0]);
const eye: Eye = { time: 0n, address: keys.galaxy, camera, frames, at, focalPx: 100, sceneOffset: [0, 0, 0] };

function pageAt(heightM = bathymetry, name = tile): GroundSamples {
  const { face, level, i, j } = name;
  const pointsM: Vector3[] = [];
  for (let y = 0; y <= GROUND_SIDE; y++) for (let x = 0; x <= GROUND_SIDE; x++) {
    const u = nodeAt(level, (i + x / GROUND_SIDE) * CELLS);
    const v = nodeAt(level, (j + y / GROUND_SIDE) * CELLS);
    pointsM.push(scale(direction(face, u, v), radiusM + heightM));
  }
  return { tile: name, radiusM, pointsM, names: [], shares: new Float32Array() };
}

const calm = valueOf(openWaters({
  seed: 23, radiusM, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
  warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.029,
  bedHeightM: () => bathymetry,
  climateAt: () => ({ warmthK: 288, windEastMS: 0, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
}));

it('draws a wet page at the face height and reports a failed vertex instead of drawing through it', () => {
  const page = pageAt();
  const still = valueOf(calm.at({ dir: [1, 0, 0] }, 0n));
  const sample = { ...still, surfaceLevelM: still.surfaceLevelM + 2.75 };
  const cellM = texelM(radiusM, tile.level) * CELLS / GROUND_SIDE;
  const tileReading = valueOf(waterTile(page, { at: spot => {
    expect(spot.cellM).toBe(cellM);
    return succeeded(sample);
  } }));
  const scene = new FlatScene();
  drawWaterTile(scene, 0, tileReading, tileReading.pointsM, 'surface');
  expect(scene.patches.count).toBe(6 * GROUND_SIDE ** 2);
  for (const pointM of tileReading.pointsM) expect(len(pointM) - radiusM).toBeCloseTo(sample.surfaceLevelM, 7);

  const dry = valueOf(waterTile(pageAt(200), { at: () => succeeded(sample) }));
  scene.clear();
  drawWaterTile(scene, 0, dry, dry.pointsM, 'surface');
  expect(scene.patches.count).toBe(0);

  const missing = failed({ kind: 'part-not-in-yet', what: 'weather over this part of the sea' });
  expect(waterTile(page, { at: () => missing })).toEqual(missing);
});

it('attaches to the ground and opens every visible body independently at the picture date', async () => {
  const seen: PlaceAsked[] = [];
  const giver: Plug = { id: 'fixture', name: 'Fixture', ticket: 'test', gives: { waters: { open: async () => ({
    async of(asked) {
      seen.push(asked);
      return succeeded<Waters>({ at: spot => {
        const here = calm.at({ dir: spot.direction, footprintM: spot.cellM }, asked.moment);
        return here.ok ? here : failed({ kind: 'outside-law', law: 'fixture', says: here.error.kind });
      } });
    },
  }) } } };
  let ready = 0, wake: () => void = () => {};
  const woke = new Promise<void>(resolve => { wake = resolve; });
  const world = await plug.world.open({ seed: 1, how: NONE, cause: () => 0,
    take: facesFor([giver], { seed: 1, how: NONE })(plug), wake: () => { if (++ready === 2) wake(); } });
  expect(plug.world.under).toEqual(['ground']);
  expect(viewNamed('waters/surface', [plug])?.label).toBe('Water surface');
  const ask: WorldAsk = { camera, bodies: null, request: {
    address: keys.galaxy, camera, frames, time: eye.time, viewChanged: false, debug: { system: 'waters/surface', showAxesAndDustBox: false, showOctree: false, octreeChannel: 'whole' },
  } };
  const page = pageAt();
  const cells = ['A1', 'A2'].map(body => ({
    address: body, pictureKey: placeKey({ ...bodyPlace(body), ground: tile }), picturePage: () => page,
    frame: childFrame(at.frame, { id: body, kind: 'body', unitPc: 1 }),
    patch: { radiusM: 10, distanceM: 50, errorM: 1 },
  }));
  world.begin?.(ask.request);
  const level = world.levels(ask).waters!;
  expect(cells.flatMap(cell => [...level.here(cell, eye)])).toEqual([]);
  expect(world.late).toHaveLength(2);
  await woke;
  expect(seen).toEqual(cells.map(({ address }) => ({ address: placeKey(bodyPlace(address)), moment: eye.time })));

  const scene = new FlatScene();
  // source: MADE_MS of engine/render/waters/world.ts, a picture without hands makes the tiles that its share of time has room for and the next one goes on
  for (let pictures = 0; pictures < cells.length; pictures++) {
    world.begin?.(ask.request);
    scene.clear();
    for (const cell of cells) for (const chosen of level.here(cell, eye)) level.flat(chosen, eye, scene, 20, 2);
  }
  world.drawView?.(scene, 'surface', ask.request);
  expect(scene.spaces.map(space => space.frame.id)).toEqual(['A1', 'A2']);
  expect(scene.patches.count).toBe(2 * 6 * GROUND_SIDE ** 2);
  expect(world.faults).toEqual([]);
});

it('keeps the coarse water beneath its four finer tiles once all are ready, in the same body only', () => {
  const sample = valueOf(calm.at({ dir: [1, 0, 0] }, 0n));
  const coarse = pageAt();
  const first = { address: 'coarse', body: 'A1', page: coarse, frame: at.frame,
    tile: valueOf(waterTile(coarse, { at: () => succeeded(sample) })) };
  const finer = [0, 1, 2, 3].map(q => {
    const page = { ...pageAt(bathymetry, { ...tile, level: tile.level + 1, i: 2 * tile.i + (q & 1), j: 2 * tile.j + (q >> 1) }), above: tile };
    return { ...first, address: 'fine ' + q, page, tile: valueOf(waterTile(page, { at: () => succeeded(sample) })) };
  });
  const other = { ...first, body: 'A2' };
  const layers = lowerWater([first, other, ...finer], slots => new Underlay(slots));
  const low = layers.mesh(0, first.tile.pointsM);
  expect(len(low[0]!)).toBeLessThan(len(first.tile.pointsM[0]!));
  expect(layers.mesh(1, first.tile.pointsM)).toBe(first.tile.pointsM);
  finer.forEach((item, k) => expect(layers.mesh(2 + k, item.tile.pointsM)).toBe(item.tile.pointsM));
  const early = lowerWater([first, other, ...finer.slice(1)], slots => new Underlay(slots));
  expect(early.mesh(0, first.tile.pointsM)).toBe(first.tile.pointsM);
});

it('reads shared incident light at the moving surface and transmits only the visible share', () => {
  const page = pageAt();
  const still = valueOf(calm.at({ dir: [1, 0, 0] }, 0n));
  const sample = { ...still, surfaceLevelM: 2.75, ice: { ...still.ice, lightTransmissionShare: 0.5 } };
  const spot = { direction: [1, 0, 0] as Vector3, cellM: 10 };
  const light = {
    incident: (at: typeof spot & { heightM?: number }) => {
      expect(at.heightM).toBe(2.75);
      return succeeded({
        directNmgy: [20, 40, 80] as Vector3, sun: at.direction, angularRadiusRad: 0, shadow: 0.25,
        skyNmgy: [4, 4, 4] as Vector3,
        others: [{ directNmgy: [200, 400, 800] as Vector3, sun: scale(at.direction, -1), angularRadiusRad: 0, shadow: 0 }],
      });
    },
  };
  const reading = valueOf(waterLightAt(light, spot, sample));
  expect(reading?.incidentDirectNmgy).toEqual([15, 30, 60]);
  const directThroughNmgy = 30 * (1 - fresnelMirrorShare(1, sample.liquidRecord!.refractiveIndex)) * 0.5;
  expect(reading?.throughDirectNmgy[1]).toBeCloseTo(directThroughNmgy, 12);
  const wet = valueOf(waterTile(page, { at: () => succeeded(sample) }, (spot, water) => waterLightAt(light, spot, water)));
  expect(enteringLightNmgy(wet.corners[0]!)).toBeCloseTo(directThroughNmgy, 12);
  const scene = new FlatScene();
  drawWaterTile(scene, 0, wet, wet.pointsM, 'light', directThroughNmgy);
  expect(scene.patches.count).toBeGreaterThan(0);
});

it('draws seasonal ice and wave foam using their measured surface shares', () => {
  const spot = { dir: [1, 0, 0] as Vector3, footprintM: 1 };
  const summer = valueOf(calm.at(spot, 0n));
  const winter = valueOf(openWaters({
    ...calm.world, climateAt: dir => ({ ...calm.world.climateAt(dir), warmthK: 258 }),
  }));
  const cold = valueOf(winter.at(spot, 0n));
  const page = pageAt();
  const colourAt = (reading: typeof summer, view: 'ice' | 'foam') => {
    const tile = valueOf(waterTile(page, { at: () => succeeded(reading) }));
    const scene = new FlatScene();
    drawWaterTile(scene, 0, tile, tile.pointsM, view);
    expect(scene.patches.count).toBeGreaterThan(0);
    return scene.patches.words[3]! & 255;
  };

  expect(viewNamed('waters/ice', [plug])?.label).toBe('Ice cover');
  expect(colourAt(summer, 'ice')).toBe(0);
  expect(colourAt(cold, 'ice')).toBe(Math.round(255 * cold.iceCoverShare));
  expect(cold.iceCoverShare).toBeGreaterThan(0.5);
  expect(colourAt({ ...summer, wave: { ...summer.wave, foamShare: 0.25 } }, 'foam')).toBe(64);
});
