import { expect, it } from 'vitest';
import { gravityM3KgS2 } from '../../../../../src/core/physics/constants';
import { childFrame, PC_PER_KM } from '../../../../../src/core/physics/frames/coordinates';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { bodiesHeld } from '../../../../../src/engine/render/picture/bodies';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import { airHost, airPart } from '../../../../../src/engine/render/volume/air/part';
import { airExtentKm } from '../../../../../src/engine/render/volume/air/record';
import { plumeHost, plumePart } from '../../../../../src/kinds/built/plume/part';
import { plumeRows } from '../../../../../src/kinds/built/plume/rows';
import { tailHost, tailPart } from '../../../../../src/kinds/cosmos/comet/part';
import { tailRows } from '../../../../../src/kinds/cosmos/comet/rows';
import { RingBook } from '../../../../../src/kinds/cosmos/ring/book';
import { EDGE, edgeTable } from '../../../../../src/kinds/cosmos/ring/shade';
import { packPuffVolume, type Born } from '../../../../../src/engine/render/volume/clouds/puffs';
import { sheetHost, sheetPart } from '../../../../../src/kinds/cosmos/ring/sheets/part';
import { sheetRows } from '../../../../../src/kinds/cosmos/ring/sheets/rows';
import { columnsSoon, channelsOf as sharesOf, mapOwn } from '../../../../../src/kinds/land/planet/giants/look';
import { giantHost, giantPart } from '../../../../../src/kinds/land/planet/giants/globe/part';
import { globeLight, globeMap, globeRows, globeShape } from '../../../../../src/kinds/land/planet/giants/globe/rows';
import { transport, transportProgram } from '../../../../../src/kinds/land/planet/living/air/transport';
import { burningAt } from '../../../../../src/makers/built/made/plumes/plume';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { tailAxes } from '../../../../../src/makers/cosmos/small-bodies/tails/axes';
import { dustSteps } from '../../../../../src/makers/cosmos/small-bodies/tails/dust';
import { ionTail } from '../../../../../src/makers/cosmos/small-bodies/tails/ions';
import { JUPITER } from '../../../../../src/makers/land/planet-sites/living/record';
import { AU, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { able } from '../../../helpers/native';
import { oldEarthAir } from '../../../kinds/land/weather/earth-air';
import { valueOf } from '../../../names/value';
import { drawSplit } from './split';

const W = 64, H = 64, EARTH = 6.371e6, GIANT = 7.15e7, channels = valueOf(channelsOf(visibleBands)), up: Vector3 = [0, -1, 0];
const offered = [tailPart, giantPart, airPart.cloudless, plumePart, sheetPart], smoky = [giantPart, airPart.steamy, plumePart, sheetPart];

async function earthAir() {
  const air = oldEarthAir(), lamp = { id: 'sun', eastNorthUp: [0.3, -0.7, 0.648] as Vector3, radiusRad: air[8]!, fluxWm2Um: [...air.slice(14, 18)], reflected: false };
  const cells = { width: 8, layers: 4, data: new Float32Array(64 * 17), cellM: 500, layerM: 250, sea: false, ice: false, rain: false };
  return valueOf(valueOf(transport(valueOf(await transportProgram()), air, [lamp], cells, 60, 11)).pack!());
}

/** The smoke of a rocket from within the air, which ends 60 km up, to where its fire burns above it. */
const trail = (fireM: Vector3, lowKm: number) => packPuffVolume({ born: Array.from({ length: 24 }, (_, i): Born => {
  const share = i / 23, atM: Vector3 = [fireM[0], -EARTH - 1e3 * (lowKm + (99 - lowKm) * share), fireM[2] * (lowKm + (99 - lowKm) * share) / 99];
  return { bornS: -40 + 30 * share, atM, drift: [0, 0, 0], grow: 0, wideM: 5000, covers: 4e7, longM: 5000, until: -700, burnt: 1, windMS: [0, 0, 0] };
}), up, cellM: 500, untilS: 20 }, EARTH, up);

/** An eye in the air of a world, a ringed giant behind it and the fire of a rocket that leaves the air; with them a moon with air and the tail of a comet before the giant, or the smoke of the rocket. */
async function sky(sun: Vector3, rocket?: { readonly smokeFromKm?: number }) {
  const scene = new LightScene({ width: W, height: H, focalPx: 60 }, visibleBands, channels), flat = new FlatScene(), root = sceneFrame(1), rows = [defaultViewRows(scene.view)];
  flat.spaces.push({ frame: root, cell: [0, 0, 0] });
  const stands = (id: string, atM: Vector3, holds: object) => {
    flat.spaces.push({ frame: childFrame(root, { id, kind: 'body', unitPc: PC_PER_KM / 1000 }), cell: [0, 0, 0], ...holds });
    rows.push(Object.assign(defaultViewRows(scene.view), atM.map(x => -x)));
  };
  const hold = (key: string, data: Float32Array): VolumeBlock => { const block = { key, revision: 1, data }; flat.volumes.hold(block); return block; };
  const air = await earthAir(), key = hold('air', air).key, column = (address: string) => ({ airColumns: [{ address, key, radiusM: EARTH, outerKm: airExtentKm(air), east: [1, 0, 0], up }] });
  const sunny = channels.wm2PerNmgy.map(x => Math.PI / x) as unknown as Vector3, lamps = [{ way: sun, wm2: sunny }];

  const fire = burningAt('winged-carrier', 60)[0]!.plume, burning = plumeRows(fire, lamps, visibleBands), fireM: Vector3 = [-3000, -EARTH - 99_000, 180_000];
  stands('world', [0, EARTH + 60, 0], { ...column('world'), ...rocket?.smokeFromKm !== undefined && { volumes: [trail(fireM, rocket.smokeFromKm)] }, plumes: [{ address: 'fire', middleM: fireM, reachM: 30_000, rows: { key: 'fire', revision: 1, ...burning } }] });
  if (!rocket) stands('moon', [-6e7, -5e7, 3.8e8], column('moon'));

  const map = valueOf(await mapOwn('jupiter', GIANT)), shares = sharesOf(JUPITER, visibleBands, 5772), { data, firsts } = globeMap(map, 2), columns = valueOf(await columnsSoon());
  hold('map', data); hold('light', globeLight('jupiter', columns, shares));
  const giant = { key: 'giant', revision: 1, ...globeRows(JUPITER, GIANT, map, 2, firsts, visibleBands, 5772, lamps) };
  const book = await RingBook.make({ inner: 1.11 * GIANT, outer: 2.35 * GIANT, depth: 1.1, ice: .93, seed: 7, like: 'saturn' }, GIANT, { sines: [sun[2]], bands: visibleBands, kelvin: 5772 }, [1024, 1024]), { sheet } = book.sheets[0]!;
  const table = edgeTable(), edge = hold('edge', Float32Array.from({ length: 4 * EDGE }, (_, i) => i % 4 < 2 ? table[Math.min((i >> 2) + i % 4, EDGE - 1)]! : 0)), common = hold('common', book.commons[0]!);
  const lit = [{ rung: 18, each: 2, blocks: Array.from({ length: 8 }, (_, j) => hold('look' + j, book.look(0, 0, 0, 18 + 2 * j))) }];
  const ring = { key: 'ring', revision: 1, ...sheetRows({ book, sheet: 0, inv: 1.1, haze: 1e-3, turnRad: 0, glow: [0, 0, 0], lamps: [{ ...lamps[0]!, wideRad: 5e-4 }], common, edge, lit }) };
  stands('giant', [1.2e8, -4.5e8, 1.2e9], {
    giants: [{ address: 'giant', shape: globeShape(JUPITER, GIANT), map: 'map', light: 'light', pieces: [], rows: giant }],
    rings: { radiusM: GIANT, sheets: [{ address: 'ring', innerRadii: sheet.r0, outerRadii: sheet.r0 + sheet.tau.length * sheet.dr, rows: ring }] },
  });

  if (!rocket) {
  const mu = gravityM3KgS2 * 1.989e30, speed = Math.sqrt(2 * mu / AU), along = Math.sqrt(1.2 * mu * AU) / AU;
  const ask = { seed: 7, radiusM: 3000, starWatts: 3.828e26, starKg: 1.989e30, fromStarM: [AU, 0, 0] as Vector3, velocityMs: [Math.sqrt(speed * speed - along * along), along, 0] as Vector3 }, { cells, ...grid } = atOnce(dustSteps(ask)), dust = { ...grid, block: hold('dust', cells) };
  const tail = tailRows({ seed: 7, time: 0n, axes: tailAxes(ask), centre: [0, 0, 0], bands: visibleBands, fromStarM: AU, star: { kelvin: SUN_K, radiusM: SUN_M, watts: 3.828e26 }, dust, ions: ionTail(ask) });
  stands('comet', [1e8, -4e8, 9e8], { cometTails: [{ address: 'tail', centre: [0, 0, 0], halfUnits: dust.mostM, rows: { key: 'tail', revision: 1, ...tail } }] });
  }

  for (const host of [tailHost(), giantHost(), airHost(), plumeHost(), sheetHost()]) valueOf(host.giveLight!({ scene: flat, reading: { eye: { time: 0n } } } as FlatFrame, scene, channels));
  const floats = Float32Array.from(rows.flatMap(row => [...row])), view = { rows: { floats, count: rows.length, stride: 24 }, eye: (i: number) => [...rows[i]!.slice(0, 3)] } as unknown as FlatView;
  return { scene, view };
}

it.runIf(able)('draws bodies that lie in each other the same by programs of their own as by one for all', async () => {
  const { scene, view } = await sky([0.6, -0.5, -0.6245]), bodies = bodiesHeld(offered, scene.customVolumes), runs = bodies.length;
  expect(bodies.map(({ parts }) => parts.map(({ id }) => id).join())).toEqual(['comet-tails', 'giants,ring-sheets', 'air without clouds,plume', 'air without clouds']);
  const one = drawSplit(scene, view, { deep: [], body: offered, runs }), own = drawSplit(scene, view, { deep: [], body: offered, own: true, runs });
  for (const { frame } of bodies) {
    const all = scene.customVolumes.splice(0);
    scene.customVolumes.push(...all.filter(volume => volume.frame !== frame));
    const less = drawSplit(scene, view, { deep: [], body: offered, runs: runs - 1 });
    scene.customVolumes.splice(0, Infinity, ...all);
    expect(less.some((x, i) => i % 12 < 3 && x !== one[i]), 'Every body shows in the picture').toBe(true);
  }
  expect(own).toEqual(one);
}, 900_000);

const shadeless = (code: string) => code.replace('if (rings == 0u) { return 1.0; }', 'if (rings == 0u || true) { return 1.0; }');
it.runIf(able)('draws the shadow of rings on the clouds of a giant, and smoke that leaves the air before it, the same by programs of their own', async () => {
  const low: Vector3 = [0.75, -0.6, 0.28], { scene, view } = await sky(low, { smokeFromKm: 15 }), bodies = bodiesHeld(smoky, scene.customVolumes), runs = bodies.length, drawn = (own: boolean, edit?: (code: string) => string, of = scene) => drawSplit(of, view, { deep: [], body: smoky, own, runs, edit });
  expect(bodies.map(({ parts }) => parts.map(({ id }) => id).join())).toEqual(['giants,ring-sheets', 'air with steam,plume']);
  const one = drawn(false), differs = (other: Float32Array) => one.reduce((sum, x, i) => sum + Number(i % 12 < 3 && x !== other[i]), 0);
  expect(differs(drawn(true, undefined, (await sky(low, {})).scene)), 'The smoke shows').toBeGreaterThan(0);
  expect(differs(drawn(true, shadeless)), 'The shadow shows').toBeGreaterThan(0);
  expect(drawn(true)).toEqual(one);
}, 900_000);
