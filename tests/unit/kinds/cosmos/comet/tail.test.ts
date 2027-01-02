import { scheduler } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { len, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { gravityM3KgS2 } from '../../../../../src/core/physics/constants';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldLevel } from '../../../../../src/engine/render/level/world';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { tailHost, tailPart, type TailSpace } from '../../../../../src/kinds/cosmos/comet/part';
import { tailRows } from '../../../../../src/kinds/cosmos/comet/rows';
import { tailWorld } from '../../../../../src/kinds/cosmos/comet/world';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import { tailAxes, type TailAsk } from '../../../../../src/makers/cosmos/small-bodies/tails/axes';
import { dustSteps, turnAt } from '../../../../../src/makers/cosmos/small-bodies/tails/dust';
import { ionTail } from '../../../../../src/makers/cosmos/small-bodies/tails/ions';
import { cometStateOf } from '../../../../../src/makers/cosmos/small-bodies/comet-now';
import { seenReachM } from '../../../../../src/session/star-systems/comets';
import { placed } from '../../../../../src/session/star-systems/scene';
import { laidSystem } from '../../../../../src/universe/systems/laid';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { AU, bodyOf, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { drawSplit } from '../../../engine/render/picture/split';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const W = 128, H = 128, mu = gravityM3KgS2 * 1.989e30, channels = valueOf(channelsOf(visibleBands));
const speed = Math.sqrt(2 * mu / AU), along = Math.sqrt(1.2 * mu * AU) / AU;
const ask: TailAsk = { seed: 7, radiusM: 3000, starWatts: 3.828e26, starKg: 1.989e30, fromStarM: [AU, 0, 0], velocityMs: [Math.sqrt(speed * speed - along * along), along, 0] };
const frame = childFrame(universeFrame(), { id: 'tail', kind: 'system', unitPc: PC_PER_KM / 1000 }), star = { kelvin: SUN_K, radiusM: SUN_M, watts: 3.828e26 };
let made: ReturnType<typeof make> | undefined;
function make() { const { cells, ...grid } = atOnce(dustSteps(ask)); return { cells, dust: { ...grid, block: { key: 'dust', revision: 1, data: cells } } }; }

function drawn(way: Vector3, aimM: Vector3, awayM: number, focalPx: number, hasGas: boolean) {
  const { dust } = made ??= make(), flat = new FlatScene(), space = flat.spaces[flat.space(frame)]! as TailSpace, ions = ionTail(ask);
  flat.volumes.hold(dust.block);
  space.cometTails = [{ address: 'tail', centre: [0, 0, 0], halfUnits: dust.mostM, rows: { key: 'rows', revision: 1,
    ...tailRows({ seed: ask.seed, time: 0n, axes: tailAxes(ask), centre: [0, 0, 0], bands: visibleBands, fromStarM: AU, star, dust, ions: hasGas ? ions : { ...ions, carbonMonoxidePerS: 0, waterPerS: 0, waterMoleculesPerS: 0 } }) } }];
  const scene = new LightScene({ width: W, height: H, focalPx }, visibleBands, channels);
  valueOf(tailHost().giveLight!({ scene: flat } as never, scene, channels));
  const row = Float32Array.from(defaultViewRows(scene.view)), eye = unit(way), eyeM = scale(eye, awayM).map((x, k) => x + aimM[k]!) as Vector3, side = Math.hypot(eye[0], eye[1]);
  row.set(eyeM); row.set([-eye[1] / side, eye[0] / side, 0], 8);
  row.set([eye[0] * eye[2] / side, eye[1] * eye[2] / side, -side], 12); row.set(eye, 16);
  return drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eyeM } as never, { deep: [], body: [tailPart], runs: 1 });
}

// source: arXiv:2503.05291 eq. 4, dust sends its cross-section times the sun's light times its albedo at the phase over pi; at a right angle the curve of Schleicher and Marcus stands at 1 and at no phase at 1.85
it.runIf(able)('sends as much sunlight as the cross-section of its dust gives', () => {
  const awayM = 4e12;
  let seen = 0, given = 0;
  // source: OURS, the head is a point to the widest picture, so its middle eighth is counted in a picture of it eight times as near, and so on
  for (const [wideM, hole] of [[8.4e11, W / 16], [1.05e11, W / 16], [1.3125e10, W / 16], [1.640625e9, 0]] as const) {
    const focalPx = W * awayM / wideM, out = drawn([.001, 0, 1], [0, 0, 0], awayM, focalPx, false);
    for (let p = 0; p < W * H; p++) {
      expect(Number.isFinite(out[12 * p + 1]!)).toBe(true);
      if (Math.max(Math.abs(p % W + .5 - W / 2), Math.abs(Math.floor(p / W) + .5 - H / 2)) > hole) seen += out[12 * p + 1]! * (awayM / focalPx) ** 2;
    }
  }
  const { cells, dust } = made!;
  const step = Math.log(dust.mostM / dust.leastM) / dust.radii, { data } = tailRows({ seed: ask.seed, time: 0n, axes: tailAxes(ask), centre: [0, 0, 0], bands: visibleBands, fromStarM: AU, star, dust, ions: ionTail(ask) }), lit = data[4 * 5 + 1]! * channels.wm2PerNmgy[1]!;
  for (let a = 0; a < dust.radii; a++) for (let b = 0; b < dust.turns; b++) {
    const k = a * dust.turns + b, dense = Math.exp(cells[2 * k]!), falls = Math.expm1(cells[2 * k + 1]!), r = dust.leastM * Math.exp((a + .5) * step), turn = turnAt((b + .5) / dust.turns * 2 - 1);
    let high = 0;
    for (let q = 0; q < 200; q++) { const up = Math.PI / 2 * ((q + .5) / 200) ** 3; high += 2 * Math.exp(-falls * (1 - Math.cos(up))) * Math.cos(up) * Math.PI / 2 * 3 * ((q + .5) / 200) ** 2 / 200; }
    given += dense * high * r ** 3 * step * (turnAt((b + 1) / dust.turns * 2 - 1) - turnAt(b / dust.turns * 2 - 1)) * AU ** 2 / ((AU + r * Math.cos(turn)) ** 2 + (r * Math.sin(turn)) ** 2);
  }
  expect(seen / (given * lit / 1.85)).toBeGreaterThan(.85);
  expect(seen / (given * lit / 1.85)).toBeLessThan(1.15);
}, 300_000);

it.runIf(able)('shows an ion tail along the wind, bluer than the dust beside it', () => {
  const awayM = 1e11, focalPx = W * awayM / 4e7, aim: Vector3 = scale(ionTail(ask).axis, 1.2e7), dust = drawn([.001, 0, 1], aim, awayM, focalPx, false), both = drawn([.001, 0, 1], aim, awayM, focalPx, true);
  const gain = (p: number, c: number) => both[12 * p + c]! - dust[12 * p + c]!, middle = H / 2 * W + W / 2;
  let most = 0; for (let p = 0; p < W * H; p++) most = Math.max(most, gain(p, 2));
  expect(most).toBeGreaterThan(0);
  expect(gain(middle, 2)).toBeGreaterThan(.1 * most);
  expect(gain(middle, 2) / gain(middle, 0)).toBeGreaterThan(dust[12 * middle + 2]! / dust[12 * middle]!);
}, 300_000);

it('stands in the picture because a comet of the system gives dust, and is made once a day', async () => {
  const spec = Array.from({ length: 200 }, (_, seed) => ({ seed: seed + 1, mass: 1, age: 4.6, metals: 0 })).find(one => makeSystem(one).bodies.some(({ kind, orbit }) => kind === 'comet' && orbit!.a * (1 - orbit!.e) < 2 * AU))!;
  const system = makeSystem(spec), periodS = (a: number) => 2 * Math.PI * Math.sqrt(a ** 3 / mu), comet = system.bodies.find(({ kind, orbit }) => kind === 'comet' && orbit!.a * (1 - orbit!.e) < 2 * AU)!;
  const years = Array.from({ length: 400 }, (_, i) => i / 400 * periodS(comet.orbit!.a)), lit = years.find(s => placed(system, frame, steps(s), null).comets?.some(({ id }) => id === comet.id));
  expect(lit).toBeDefined();
  const asked: TailAsk[] = [], world = tailWorld({ wake() {} } as never, async told => { asked.push(told); return { radii: 2, turns: 2, leastM: 1e6, mostM: 4e11, cells: new Float32Array(8) }; });
  const tails = async (s: number) => {
    const scene = placed(system, frame, steps(s), null), at = scene.comets!.find(({ id }) => id === comet.id)!, parent = { address: 'g>s', materialize: () => ({ scene }) }, eye = { at: { frame, cell: [0, 0, 0], offset: [at.position[0], at.position[1], at.position[2] + 1e10] }, focalPx: 500 };
    let found: TailSpace['cometTails'];
    for (let i = 0; i < 2; i++) {
      world.begin?.({} as never);
      const level = world.levels({ request: { pictureBands: visibleBands } } as never)['comet-tails/tail'] as WorldLevel<never>, out = new FlatScene();
      for (const cell of level.here(parent as never, eye as never)) level.flat(cell, eye as never, out, 1, 0);
      found = (out.spaces.find(({ frame: { id } }) => id === frame.id) as TailSpace | undefined)?.cometTails;
      await scheduler.yield();
    }
    return found?.filter(({ address }) => address === `g>s/${comet.id}/tail`) ?? [];
  };
  const day = Math.ceil(lit! / 86400) * 86400 + 3600, [one] = await tails(day);
  expect(one!.rows.points).toHaveLength(1);
  const first = asked.length;
  await tails(day + 600);
  expect(asked).toHaveLength(first);
  await tails(day + 86400);
  expect(asked.length).toBeGreaterThan(first);
  expect(len(asked[0]!.fromStarM) / AU).toBeLessThan(6);
}, 300_000);

it('sees no tail on Halley beyond Neptune, and a long one when it is back at the Sun', () => {
  const system = laidSystem('sol'), halley = bodyOf(system, 'Halley')!, reachAt = (years: number) => seenReachM(cometStateOf(system, halley, steps(years * YEAR_S))!);
  // source: eso.org/public/news/eso0328, at 28 au in March 2003 a point without a coma: a 2000 px lens of a radian shows no pixel of this from the Earth
  for (const years of [0, 20]) expect(2000 * reachAt(years) / (26 * AU)).toBeLessThan(.01);
  expect(reachAt(35.3)).toBe(1e10);
});
