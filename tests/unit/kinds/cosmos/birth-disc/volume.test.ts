import { scheduler } from 'node:timers/promises';
import { appendFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldLevel } from '../../../../../src/engine/render/level/world';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import { birthRecordFromHostDisc } from '../../../../../src/kinds/cosmos/birth-disc/from-birth';
import { waves, white } from '../../../../../src/kinds/cosmos/birth-disc/bands';
import { optics, starSpec } from '../../../../../src/kinds/cosmos/birth-disc/optics';
import { DENSITY_SCALE, gridSteps, lightSteps } from '../../../../../src/kinds/cosmos/birth-disc/volume/grid';
import { birthHost, birthPart, type DiscSpace } from '../../../../../src/kinds/cosmos/birth-disc/volume/part';
import { discRows } from '../../../../../src/kinds/cosmos/birth-disc/volume/rows';
import { discWorld } from '../../../../../src/kinds/cosmos/birth-disc/volume/world';
import { succeeded } from '../../../../../src/core/result';
import { fromHalf } from '../../../../../src/core/memory/f16';
import { bornDiscs } from '../../../../../src/session/star-systems/disc';
import { placed } from '../../../../../src/session/star-systems/scene';
import type { Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { systemAt } from '../../../../../src/universe/births/face';
import { birthParameter } from '../../../../../src/makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../../src/universe/systems/record';
import { reachAu } from '../../../../../src/kinds/cosmos/birth-disc/volume/winds';
import { drawSplit } from '../../../engine/render/picture/split';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const spec = { seed: 23, mass: 1, age: 2e-3, metals: 0, stars: 1 };
const born = valueOf(systemAt(spec, 0n)), hostDisc = born.discs.find(disc => disc.hasDisc && disc.alive)!;
const tell = (...words: readonly string[]) => { if (process.env.DISC_PICTURES) appendFileSync(process.env.DISC_PICTURES + '/numbers.txt', words.join(' ') + '\n'); };
const AXES = [1, 0, 0, 0, 1, 0, 0, 0, 1], um = waves(visibleBands) as [number, number, number], channels = valueOf(channelsOf(visibleBands));
const frame = childFrame(universeFrame(), { id: 'young', kind: 'system', unitPc: PC_PER_KM / 1000 });

async function timed<T>(what: string, steps: AsyncGenerator<void, T>): Promise<T> {
  let longest = 0, all = 0;
  for (;;) {
    const from = performance.now(), next = await steps.next(), ms = performance.now() - from;
    if (all) longest = Math.max(longest, ms);
    all += ms;
    if (next.done) { tell(`MS ${what}: whole ${all.toFixed(0)}, longest piece ${longest.toFixed(1)}`); return next.value; }
  }
}
const disc = birthRecordFromHostDisc(hostDisc), W = 160, H = 160;
const block = (key: string, data: Float32Array): VolumeBlock => ({ key, revision: 1, data });
const made = (async () => {
  const grid = valueOf(await timed('grid', gridSteps(disc))), light = valueOf(await timed('light', lightSteps({ birth: disc, um })));
  return { grid: { ...grid, block: block('dust', grid.data) }, light: { ...light, block: block('light', light.data) } };
})();

async function drawn(way: Vector3, awayAu: number, focalPx: number, lit = true) {
  const { grid, light } = await made, flat = new FlatScene(), space = flat.spaces[flat.space(frame)]! as DiscSpace;
  for (const held of [grid.block, light.block]) flat.volumes.hold(held);
  space.birthDiscs = [{ address: 'disc', centre: [0, 0, 0], halfUnits: reachAu(disc) * AU,
    rows: { key: 'rows', revision: 1, ...discRows({ birth: disc, axes: AXES, centre: [0, 0, 0], bands: visibleBands, grid, light: lit ? light : undefined }) } }];
  const scene = new LightScene({ width: W, height: H, focalPx }, visibleBands, channels);
  valueOf(birthHost().giveLight!({ scene: flat } as never, scene, channels));
  const row = Float32Array.from(defaultViewRows(scene.view)), eye = unit(way), eyeM = scale(eye, awayAu * AU), side = Math.hypot(eye[0], eye[1]);
  row.set(eyeM); row.set([-eye[1] / side, eye[0] / side, 0], 8);
  row.set([eye[0] * eye[2] / side, eye[1] * eye[2] / side, -side], 12); row.set(eye, 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eyeM } as never, { deep: [], body: [birthPart], runs: 1 });
  return { at: (x: number, y: number) => out.slice(12 * (y * W + x), 12 * (y * W + x) + 8), out };
}
function keepPicture(name: string, out: ArrayLike<number>) {
  if (!process.env.DISC_PICTURES) return;
  const most = [...Array(W * H).keys()].map(i => out[12 * i + 1]!).sort((a, b) => a - b)[Math.floor(.995 * W * H)]!;
  writeFileSync(`${process.env.DISC_PICTURES}/${name}.ppm`, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), Buffer.from([...Array(3 * W * H).keys()].map(i => Math.min(255, 255 * Math.sqrt(Math.max(out[12 * Math.floor(i / 3) + i % 3]!, 0) / most))))]));
}

const across = 2.6 * hostDisc.gasOuterAu, farAu = 40 * hostDisc.gasOuterAu, focalPx = W * farAu / across;

it.runIf(able)('draws the dust of a seeded young star, bright from above, with a dark lane from its edge', async () => {
  const above = await drawn([.05, -.3, .95], farAu, focalPx), edge = await drawn([.02, -1, .03], farAu, focalPx);
  keepPicture('above', above.out); keepPicture('edge', edge.out); keepPicture('near', (await drawn([.3, -.9, .35], .8 * hostDisc.gasOuterAu, .7 * W)).out);
  expect(Array.from(above.out).every(Number.isFinite)).toBe(true);
  const ring = Array.from({ length: 16 }, (_, i) => above.at(Math.round(80 + 18 * Math.cos(i * Math.PI / 8)), Math.round(80 + 18 * Math.sin(i * Math.PI / 8)))[1]!);
  expect(Math.min(...ring)).toBeGreaterThan(0);
  const column = (x: number) => Array.from({ length: 61 }, (_, i) => edge.at(x, 50 + i)[1]!), side = column(95), brightest = Math.max(...side);
  expect(side[30]!).toBeLessThan(.7 * brightest);
}, 300_000);

// source: Beer and Lambert, a way out of the disc of depth tau takes 1 - exp(-tau) of the starlight; the rows of heights as in disc.wgsl birth_height
async function caughtShare() {
  const { grid } = await made, [radii, rows, round] = grid.shape, halves = new Uint16Array(grid.data.buffer), [small, medium] = optics(um[1]!);
  let caught = 0, all = 0;
  for (let j = 0; j < rows; j++) {
    const u = (2 * j + 1) / rows - 1, lat = Math.PI / 2 * u * (.42 + .58 * u * u), wide = Math.cos(lat) * (.42 + 3 * .58 * u * u);
    for (let k = 0; k < round; k++) {
      const at = 4 * ((j * radii + radii - 1) * round + k), depth = (fromHalf(halves[at + 2]!) * (small[0] + small[1]) + fromHalf(halves[at + 3]!) * (medium[0] + medium[1])) / DENSITY_SCALE;
      caught += wide * (1 - Math.exp(-depth)); all += wide;
    }
  }
  return caught / all;
}

it.runIf(able)('sends out no more light than it takes from its star', async () => {
  const star = starSpec(disc, um)[1]! * white(visibleBands)[1]! * channels.wm2PerNmgy[1]!, ways: Vector3[] = [[.05, -.3, .95], [.1, -.8, .6], [.1, -.95, .3], [.02, -1, .03]];
  // source: Gauss's rule is not needed for a bound; each way stands for its share of the height of a half sphere
  const share = [.22, .33, .3, .15];
  const wide = 4 * hostDisc.gasOuterAu, focal = W * farAu / wide, pixelSr = 1 / focal ** 2;
  let powerAu2 = 0;
  for (const [i, way] of ways.entries()) {
    const { out } = await drawn(way, farAu, focal);
    let sum = 0;
    for (let p = 0; p < W * H; p++) sum += out[12 * p + 1]! * pixelSr;
    powerAu2 += share[i]! * 4 * Math.PI * farAu ** 2 * sum;
  }
  // source: optics.ts starSpec, the star's radiance over its disc, pi R² / 4 pi; all its light is (4 pi)² times that
  const taken = powerAu2 / (16 * Math.PI ** 2 * star);
  const caught = await caughtShare();
  tell('SHARE of the starlight that the dust sends on', taken.toFixed(4), 'of the share it takes', caught.toFixed(4));
  expect(taken).toBeGreaterThan(.05 * caught);
  // source: ESTIMATE, grains take some of what they catch; in visible light their own heat adds nothing that counts. A tenth for the four ways that stand for a sphere
  expect(taken).toBeLessThan(1.1 * caught);
}, 300_000);

it('stands in the picture because the births gave the star a disc, coarse first and then with its scattered light', async () => {
  const { grid, light } = await made, asked: string[] = [];
  const world = discWorld({ wake() {} } as never, { grid: async () => { asked.push('grid'); return succeeded(grid); }, light: async () => { asked.push('light'); return succeeded(light); } });
  const scene = placed(born.system, frame, 0n, null), bare = scene.spheres.map(sphere => ({ ...sphere }));
  bornDiscs(scene.spheres, born, born.system);
  const discsOf = async (spheres: readonly Sphere[]) => {
    const parent = { address: 'g>s', materialize: () => ({ scene: { ...scene, spheres } }) }, eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 1e13] }, focalPx: 500 };
    let discs: DiscSpace['birthDiscs'];
    for (let i = 0; i < 2; i++) {
      world.begin?.({} as never);
      const level = world.levels({ request: { pictureBands: visibleBands } } as never)['birth-disc/volume'] as WorldLevel<never>, out = new FlatScene();
      for (const cell of level.here(parent as never, eye as never)) level.flat(cell, eye as never, out, 1, 0);
      discs = (out.spaces.find(space => space.frame.id === frame.id) as DiscSpace | undefined)?.birthDiscs;
      await scheduler.yield();
    }
    return discs ?? [];
  };
  expect(await discsOf(bare)).toEqual([]);
  expect(asked).toEqual([]);
  const [one] = await discsOf(scene.spheres);
  expect(asked).toEqual(['grid', 'light']);
  expect(one!.rows.points).toHaveLength(2);
  expect(one!.halfUnits).toBeCloseTo(reachAu(disc) * AU, -6);
}, 300_000);

it.runIf(able)('opens outward as its own warmth lets it, and fades out with no edge', async () => {
  const aspect = (au: number) => birthParameter(disc, 'h100') / 100 * (au / 100) ** birthParameter(disc, 'flare');
  // source: arXiv:astro-ph/9706042 eq. 14, some 21 K at a hundred au from a star like the Sun, where gas of 2.34 stands .09 of the way up
  expect(aspect(100) * Math.sqrt(hostDisc.hostMassKg / 1.989e30)).toBeGreaterThan(.07);
  expect(aspect(100) * Math.sqrt(hostDisc.hostMassKg / 1.989e30)).toBeLessThan(.12);
  expect(aspect(200)).toBeGreaterThan(1.1 * aspect(100));
  expect(birthParameter(disc, 'rd')).toBe(hostDisc.scaleAu);
  const wideAu = 900, { out } = await drawn([.05, -1, .2], 4e4, W * 4e4 / wideAu), lit = (au: number) => { const x = Math.round(W / 2 + au / wideAu * W); let sum = 0; for (let y = 0; y < H; y++) sum += out[12 * (y * W + x) + 1]! + out[12 * (y * W + W - 1 - x) + 1]!; return sum; };
  const columns = Array.from({ length: 12 }, (_, i) => lit(60 + 25 * i));
  for (let i = 1; i < columns.length; i++) { expect(columns[i]! / columns[i - 1]!).toBeLessThan(1); expect(columns[i]! / columns[i - 1]!).toBeGreaterThan(.2); }
}, 300_000);
