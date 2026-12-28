import * as assert from './bits';
import { broken } from '../../../src/core/result';
import { PC_PER_KPC } from '../../../src/core/physics/frames/coordinates';
import { numberOf, readNumber } from '../../../src/names/number';
import { USUAL_UNIVERSE } from '../../../src/core/random/universe';
import { faceOf } from '../../../src/core/math/cube';
import { add, scale, unit } from '../../../src/makers/land/terrain-processes/noise';
import { makePage } from '../../../src/kinds/land/planet/land/page';
import { groundHeight, world, type Land } from '../../../src/makers/land/planet-sites/land/ground/relief';
import { MOST, outward, placed, systemFrame } from '../../../src/session/star-systems/scene';
import { generateProceduralSplats } from '../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { sceneFrame } from '../../../src/universe/time/scene-frames';
import { galaxyScale } from '../../../src/makers/cosmos/galaxy/scene/units';
import { CameraStarfieldRefiner } from '../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../src/makers/cosmos/galaxy/types';
import { vtCellIndex, vtCellSize } from '../../../src/universe/web/lattice';
import { FarStars } from '../../../src/search/distance/far';
import { specOf } from '../../../src/search/find';
import { held, starOf } from '../../../src/session/galaxy/star';
import { galaxySeed, placeOf as recoverStar } from '../../../src/universe/address';
import { keyOf, type Sky } from '../../../src/universe/catalogue';
import { NONE, specIn, withLife } from '../../../src/universe/common';
import type { Vec3 } from '../../../src/universe/interface';
import { edited } from '../../../src/universe/systems/edit';
import { makeSystem } from '../../../src/universe/systems/make';
import { places } from '../../../src/universe/systems/orbits/orbit';
import { worldSeed } from '../../../src/universe/systems/record';
import { inOrder, neighbourhood, type Stop } from './catalogue';

export const groundDirection: Vec3 = [0.48, -0.64, 0.60];
export const groundLevel = 10, pageLevel = 3;
const moment = 0n;
type Cell = [level: number, x: number, y: number, z: number];
type Star = ReturnType<typeof starOf>;

function terrain(land: Land, radiusM: number, reverse: boolean, page: boolean) {
  const globe = world(land, radiusM);
  const sample = groundHeight(globe, groundLevel);
  const nearby = unit(add(groundDirection, [reverse ? -0.01 : 0.01, 0, 0]));
  sample(nearby);
  const heightM = sample(groundDirection);
  assert.ok(Number.isFinite(heightM));
  const { face, u, v } = faceOf(groundDirection);
  const tile = (x: number) => Math.floor((x + 1) * 2 ** (pageLevel - 1));
  return { heightM, page: page ? makePage(globe, face, pageLevel, tile(u), tile(v)) : null };
}

function landOnPlanet(stars: Star[], kpcPerUnit: number, reverse: boolean, page: boolean) {
  for (const star of stars) {
    const system = withLife(edited(makeSystem(specIn(specOf(star), NONE)), {}), NONE);
    const frame = systemFrame(system, sceneFrame(kpcPerUnit), star.at);
    const positionsM = places(system, moment);
    for (const planet of system.bodies) {
      if (planet.kind !== 'planet') continue;
      const centerM = outward(system)(positionsM.get(planet.id)!);
      const eyeM = add(centerM, scale(reverse ? [0, 1, 0] : [1, 0, 0], 1.001 * planet.radius));
      const scene = placed(system, frame, moment, eyeM, MOST, planet.id);
      const land = scene.spheres.find(b => b.id === planet.id)?.land;
      if (!land) continue;
      assert.equal(system.spec.seed, star.seed);
      return {
        star, system, planet, positionsM: Object.fromEntries(positionsM), land,
        worldSeed: worldSeed(system, planet), ...terrain(land, planet.radius, reverse, page),
      };
    }
  }
  broken('No planet with ground among the listed stars');
}

export function visit(sky: Sky, stop: Stop, reverse: boolean) {
  const { rows, galaxies, record, params } = neighbourhood(sky, stop, reverse);
  const seed = galaxySeed(USUAL_UNIVERSE, record.address);
  const data = generateProceduralSplats(params), ctx = data.structureCtx;
  const refiner = new CameraStarfieldRefiner();
  const { baseStars, baseCount } = refiner.setModel(keyOf(record.address), ctx, data.resolvedStarLum1e6LsunR);
  const kpcPerUnit = galaxyScale(params);
  const level = 8, x = vtCellIndex(0.45, level), y = vtCellIndex(0.12, level);
  const grid: Cell[] = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) grid.push([level, x + i, y + j, 0]);
  const cells = inOrder(grid, reverse, cell => {
    const block = refiner.cell(...cell);
    const words = new Uint32Array(block.buffer, block.byteOffset, block.length);
    const stars: Star[] = [];
    for (let i = 0; i < block.length; i += RADIATIVE_SPLAT_3D_FLOATS) {
      const star = starOf(seed, ctx, held(block, words, i));
      if (star.light > 0) {
        assert.deepEqual(star.in.slice(0, 4), cell);
        stars.push(star);
      }
    }
    return { cell, block, stars };
  });
  const stars = cells.flatMap(c => c.stars);
  const far = new FarStars(sky, USUAL_UNIVERSE);
  const reopened = inOrder(stars, reverse, star => far.star(record.address, star.in));
  assert.deepEqual(reopened, stars);
  const outside = stars.filter(s => s.at.some((x, i) => vtCellIndex(x, s.in[0]) !== s.in[i + 1])).length;
  const here = cells[4]!;
  const landing = landOnPlanet(here.stars, kpcPerUnit, reverse, !!stop.fixed);
  const star = landing.star;
  assert.deepEqual(star.in.slice(0, 4), here.cell);
  assert.deepEqual(recoverStar(seed, star.seed, star.at), star.in);
  const number = numberOf({ galaxy: record.address, star, body: landing.planet.id });
  assert.ok(number);
  const destination = readNumber(number);
  assert.ok('galaxy' in destination && destination.star);
  assert.deepEqual(destination.galaxy, record.address);
  assert.equal(destination.body, landing.planet.id);
  assert.deepEqual(far.star(destination.galaxy, destination.star), star);
  const edgePc = vtCellSize(level) * kpcPerUnit * PC_PER_KPC;
  return {
    stop, rows, galaxies, record, seed, drawnSeed: params.seed, kpcPerUnit,
    baseStars, baseCount, cells, edgePc, outside, number, ...landing,
  };
}
export type Visit = ReturnType<typeof visit>;
