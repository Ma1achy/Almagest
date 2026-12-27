// Finds where one lands among the plants of an alien land, by what each landing must meet, and keeps the places (src/ui/flight/wild-landings.json):
//   npx vite-node --config vite.config.ts tools/landings/keep-wild-landings.ts
// tests/unit/interface/wild-landings.test.ts comes down at each and checks the same causes there.
import { readFileSync, writeFileSync } from 'node:fs';
import { faceOf } from '../../src/core/math/cube';
import { convertVector, type Vec3 } from '../../src/core/camera/frames';
import { placed, systemFrame } from '../../src/engine/worlds/system/index';
import { systemFrames } from '../../src/engine/worlds/scene';
import { livingPlanet } from '../../src/kinds/planet/living/of-body';
import { globeOf } from '../../src/kinds/planet/living/ground/relief';
import { taken } from '../../src/makers/alien/wild/claim';
import { landOn, spotOn } from '../../src/makers/alien/wild/tell';
import { inTheWay, plants } from '../../src/makers/alien/wild/stand';
import { growthOf } from '../../src/makers/flora/sites/grown';
import { steps } from '../../src/universe/time/clock';
import { MOST, withLife } from '../../src/universe/common';
import { sceneFrame } from '../../src/universe/time/scene-frames';
import { makeSystem } from '../../src/universe/systems/make';

interface Landing { id: string; name: string; seed: number; mass: number; world: string; lat: number; lon: number; seconds: number }
type World = Pick<Landing, 'seed' | 'mass' | 'world'>;
interface Wants { land: string; /** Height of the sinking sun, degrees. */ sunDeg: readonly [number, number] }
const WANTS: Record<string, Wants> = {
  'land-wild-fungi': { land: 'fungus', sunDeg: [14, 20] },
  'land-wild-roofs': { land: 'pane', sunDeg: [14, 20] },
  // The sun has just set, so that the trees are seen to shine.
  'land-wild-lamps': { land: 'tethra', sunDeg: [-7, -4] },
};
const LEAST_HELD = 0.35, LEAST_SORTS = 2, AROUND_M = 60, SHORE_M = 5, CLEAR_M = 0.5;
const STEPS_OUT = 80, STEP_M = 9, HOURS = 192, WORLDS = 4000, MASSES = [0.86, 1, 1.04, 1.2];
const IMAGINED = { ...MOST, peoples: 0 };
// source: the golden angle, which spreads any number of steps evenly round a place.
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const RAD = Math.PI / 180, KEPT = new URL('../../src/ui/flight/wild-landings.json', import.meta.url);
const upAt = (lat: number, lon: number): Vec3 => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const dot = (a: readonly number[], b: readonly number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0);
const round = (deg: number) => Math.round(1e6 * deg) / 1e6;
const unit = (v: readonly number[]) => v.map(x => x / Math.hypot(...v)) as Vec3;

const systemOf = ({ seed, mass }: Pick<World, 'seed' | 'mass'>) => withLife(makeSystem({ seed, mass, age: 4.6, metals: 0 }), IMAGINED);
function* worldsWith(land: string, first: World): Generator<World> {
  const from = [first, ...Array.from({ length: WORLDS }, (_, seed) => ({ seed, mass: MASSES[seed % MASSES.length]! }))];
  for (const { seed, mass } of from) {
    const system = systemOf({ seed, mass });
    for (const body of system.bodies) if (landOn(system, body, IMAGINED)?.name === land) yield { seed, mass, world: body.id };
  }
}

/** The way to the brightest sun on the ground's axes, over one turn of the world. */
function sunOver(world: World) {
  const system = systemOf(world), frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);
  const at = (seconds: number) => { const scene = placed(system, frame, steps(seconds), null); return { scene, ball: scene.spheres.find(s => s.id === world.world)! }; };
  const turnS = Math.abs(at(0).ball.spin?.periodS ?? Infinity);
  return !Number.isFinite(turnS) ? [] : Array.from({ length: HOURS }, (_, k) => {
    const seconds = Math.round(k * turnS / HOURS), { scene, ball } = at(seconds), from = (s: typeof ball) => s.position.map((x, i) => x - ball.position[i]!);
    const light = (s: typeof ball) => s.radiusM ** 2 * s.temperatureK ** 4 / dot(from(s), from(s));
    const sun = scene.spheres.filter(s => s.albedo === undefined).reduce((best, s) => light(s) > light(best) ? s : best);
    const { ground } = systemFrames(scene).solid!.find(s => s.frame.id.endsWith(`/${world.world}`))!;
    return { seconds, way: unit(convertVector(unit(from(sun)), frame, ground)) };
  });
}

function placeOn(world: World, { sunDeg: [low, high] }: Wants): Pick<Landing, 'lat' | 'lon' | 'seconds'> | null {
  const system = systemOf(world), body = system.bodies.find(b => b.id === world.world)!, land = landOn(system, body, IMAGINED)!, spot = spotOn(system, body, IMAGINED);
  if (!spot) return null;
  const planet = livingPlanet(system, body), radiusM = body.radius, { causes } = growthOf({ planet, radiusM, globe: globeOf(planet, radiusM), grown: true }), hours = sunOver(world);
  for (let n = 0; n < STEPS_OUT; n++) {
    const outDeg = STEP_M * Math.sqrt(n) / radiusM / RAD, lat = round(spot.lat + outDeg * Math.sin(n * GOLDEN)), lon = round(spot.lon + outDeg * Math.cos(n * GOLDEN) / Math.cos(spot.lat * RAD));
    const up = upAt(lat, lon), { face, u, v } = faceOf(up), [x, y] = causes.onFace(face, u, v), here = causes.at(face, x, y), held = taken(land, here, up);
    if (here.bank <= SHORE_M || here.h <= SHORE_M || held < LEAST_HELD) continue;
    const heights = hours.map(h => Math.asin(dot(h.way, up)) / RAD), hour = heights.findIndex((h, k) => k > 0 && h >= low && h <= high && h < heights[k - 1]!);
    if (hour < 0) continue;
    const near = land.sorts.filter((_, q) => !plants(land, q, face, [x - AROUND_M, y - AROUND_M, x + AROUND_M, y + AROUND_M], (a, b) => causes.at(face, a, b), (a, b) => causes.dir(face, a, b), (a, b) => causes.crowds(face, a, b))[Symbol.iterator]().next().done);
    if (near.length < LEAST_SORTS || [...inTheWay(land, causes, face, x - 12, y - 12, x + 12, y + 12)].some(t => Math.hypot(t.x - x, t.y - y) <= t.R + CLEAR_M)) continue;
    console.log(`  sun ${heights[hour]!.toFixed(1)}, ${here.h.toFixed(0)} m, ${here.T.toFixed(0)} C, wet ${here.wet.toFixed(2)}, held ${held.toFixed(2)}, ${near.length} of ${land.sorts.length} sorts`);
    return { lat, lon, seconds: hours[hour]!.seconds };
  }
  return null;
}

const kept = JSON.parse(readFileSync(KEPT, 'utf8')) as Landing[];
const found = kept.map(landing => {
  const wants = WANTS[landing.id]!;
  for (const world of worldsWith(wants.land, landing)) {
    const place = placeOn(world, wants);
    console.log(landing.id, world.seed, world.mass, world.world, place ?? 'has no place that fits');
    if (place) return { id: landing.id, name: landing.name, ...world, ...place };
  }
  throw new Error('No world has a place for ' + landing.id);
});
writeFileSync(KEPT, `[\n${found.map(l => ` ${JSON.stringify(l)}`).join(',\n')}\n]\n`);
