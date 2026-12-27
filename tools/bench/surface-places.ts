import { findPlace } from '../../src/app/bench/places';
import { loadUniversePlace } from '../../src/app/bench/load-place';
import { faceOf, finestLevel } from '../../src/core/cube';
import { convertVector, type Vec3 } from '../../src/core/frames';
import { fieldsWith, groundOfCell, worldFor } from '../../src/engine/fields/near';
import { cellLevel, placeContext, type NearGround } from '../../src/engine/place';
import { tree } from '../../src/kinds/tree/index';
import { CELL, treesIn } from '../../src/kinds/tree/sown';
import { groundHeight, world } from '../../src/kinds/planet/land/relief';
import { wet } from '../../src/kinds/planet/living/record';
import { growthOf } from '../../src/makers/flora/sites/grown';
import type { openCatalogue } from '../../src/universe/catalogue';
import { makeSessionHost } from '../../tests/unit/engine/place-host';

// source: the golden angle, which spreads any number of places evenly over a sphere.
const GOLDEN_DEG = 180 * (3 - Math.sqrt(5)), LOOKED_AT = 4000;

export type SurfaceId = 'ground' | 'plants';
export interface Causes { /** Metres of dry ground over the sea; without end where there is no sea. */ aboveSeaM: number; /** Cosine of the sun's distance from overhead. */ sun: number; trees?: number }
export interface SurfacePlace { lat: number; lon: number; wants: Causes }

const RAD = Math.PI / 180;
const upAt = (lat: number, lon: number): Vec3 => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const unit = (v: readonly number[]) => v.map(x => x / Math.hypot(...v)) as Vec3;

/** What the ground of a place's world is like at a latitude and longitude, at the place's moment. */
export async function causesOn(id: SurfaceId, sky: ReturnType<typeof openCatalogue>) {
  const place = findPlace(id), session = makeSessionHost();
  await loadUniversePlace(session, place, { sky });
  const { spheres } = session.starSystem.scene!, ball = spheres.find(s => s.id === place.where.body)!, star = spheres.find(s => s.id === 'A')!;
  const { ground } = session.flightFrames().solid!.find(s => s.frame.id.endsWith(`/${place.where.body}`))!;
  const toSun = unit(convertVector(unit(star.position.map((x, i) => x - ball.position[i]!)), session.starSystem.frame!, ground));
  const { radiusM, gravity = 0 } = ball, land = ball.land!, height = groundHeight(world(land, radiusM), finestLevel(radiusM));
  const sea = !!ball.planet && wet(ball.planet), shore = sea ? growthOf(worldFor(land, radiusM).living!).causes : undefined;

  const aboveSeaM = (up: Vec3) => {
    if (!shore) return Infinity;
    const { face, u, v } = faceOf(up), highM = height(up);
    if (highM <= 0) return highM;
    return shore.at(face, ...shore.onFace(face, u, v)).bank > 0 ? highM : 0;
  };
  const trees = (up: Vec3) => {
    const { face, u, v } = faceOf(up), level = cellLevel(radiusM, CELL), n = 2 ** level;
    const cell = { frame: ground.id, level, at: [face, Math.floor((u + 1) / 2 * n), Math.floor((v + 1) / 2 * n)] as Vec3 };
    const near: NearGround = { body: ball.id, frame: ground.id, radiusM, gravity, seed: ball.planet!.seed, eyeM: [0, 0, 0], land };
    const fields = fieldsWith([tree], groundOfCell(land, radiusM, cell));
    return [...treesIn(placeContext(tree, cell, near, fields, { amount: 1, sorts: 'oak' }), cell)].length;
  };
  return ({ lat, lon, wants }: SurfacePlace): Causes => {
    const up = upAt(lat, lon), sun = up.reduce((sum, x, i) => sum + x * toSun[i]!, 0), dry = sun < wants.sun ? -Infinity : aboveSeaM(up);
    return { aboveSeaM: dry, sun, ...wants.trees !== undefined && { trees: dry < wants.aboveSeaM ? 0 : trees(up) } };
  };
}
export const meets = (found: Causes, wants: Causes) => found.aboveSeaM >= wants.aboveSeaM && found.sun >= wants.sun && (found.trees ?? 0) >= (wants.trees ?? 0);

export function find(at: (place: SurfacePlace) => Causes, wants: Causes): SurfacePlace {
  for (let k = 0; k < LOOKED_AT; k++) {
    const lat = Math.round(100 * Math.asin(1 - 2 * (k + 0.5) / LOOKED_AT) / RAD) / 100, lon = Math.round(100 * ((k * GOLDEN_DEG + 180) % 360 - 180)) / 100;
    const place = { lat, lon, wants };
    if (meets(at(place), wants)) return place;
  }
  throw new Error('No place looked at meets ' + JSON.stringify(wants));
}
