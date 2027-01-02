import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene, type CustomVolumeGiver } from '../../../../../src/engine/render/picture/contract';
import type { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { defaultViewRows, RENEW_RECTS } from '../../../../../src/engine/render/picture/pack';
import { sight } from '../../../../../src/engine/render/picture/projection';
import { RenewedPlaces } from '../../../../../src/engine/render/picture/renew';
import { airHost, type AirSpace } from '../../../../../src/engine/render/volume/air/part';
import { packPuffVolume, type Born } from '../../../../../src/engine/render/volume/clouds/puffs';
import type { FlameSpace } from '../../../../../src/engine/render/volume/clouds/live';
import type { VolumeSpace } from '../../../../../src/engine/render/volume/march/layout';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { profileMs } from '../../../../../src/core/tape/profile';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';

const view = { width: 960, height: 600, focalPx: 600 }, channels = valueOf(channelsOf(visibleBands));
const galaxy = (at: Vector3, side = 512, more: Partial<CustomVolumeGiver> = {}): CustomVolumeGiver => ({
  kind: 'custom-volume', address: 'g' + at.join(), frame: 0, unitM: 3e19, hookId: 1, least: [at[0] - 1, at[1] - 1, at[2] - 1], edge: 2, params: [1, 2, 3, 0],
  blocks: [{ key: 'matter/' + side, revision: 0, data: new Float32Array(4) }, { key: 'colour', revision: 0, data: new Float32Array(4) }], ...more,
});
const scene = (...volumes: CustomVolumeGiver[]) => { const one = new LightScene(view, visibleBands, channels); volumes.forEach(volume => one.add(volume)); return one; };
const rectsOf = (found: ReturnType<RenewedPlaces['since']>) => found === 'goes on' ? expect.fail('A sky without worlds has places') : found;
const seen = (now: readonly (LightScene | [LightScene, string])[]) => { const places = new RenewedPlaces(new Set([1])); return now.map(one => { const [what, filled] = Array.isArray(one) ? one : [one, 'yes'] as const; return rectsOf(places.since(what, undefined, () => filled)); }); };
const home = galaxy([0, 0, 10]), far = galaxy([12, 4, 40]);

it('asks for the whole frame at first, and for nothing when only points have come', () => {
  expect(seen([scene(home), scene(home)])).toEqual([undefined, []]);
});

it('asks for the place of one galaxy that has come, gone or grown finer, and for no other', () => {
  const [, came, finer, gone] = seen([scene(home), scene(home, far), scene(home, galaxy([12, 4, 40], 64)), scene(home)]);
  for (const rects of [came, finer, gone]) {
    expect(rects).toHaveLength(1);
    const [left, top, right, bottom] = rects![0]!, x = 480 + 600 * 12 / 40, y = 300 + 600 * 4 / 40;
    expect([left < x, top < y, right > x, bottom > y]).toEqual([true, true, true, true]);
    expect((right - left) * (bottom - top)).toBeLessThan(50 * 50);
  }
});

it('asks for the places of the galaxies once the program that draws them stands, over a world too', () => {
  for (const world of [false, true]) {
    const places = new RenewedPlaces(new Set([1])), one = () => { const made = scene(home); if (world) made.hitEmitters.add(1); return made; };
    places.since(one(), undefined, () => 'yes', () => undefined);
    const before = places.since(one(), undefined, () => 'yes', () => undefined), stands = places.since(one(), undefined, () => 'yes', () => 'galaxies');
    expect(before === 'goes on' ? [] : before).toEqual([]);
    expect(stands).toHaveLength(1);
  }
});

it('asks only for the place of a nebula that has come into its galaxy', () => {
  const [, came] = seen([scene({ ...home, inside: [] }), scene({ ...home, inside: [{ key: 'nebula', at: [.5, 0, 10], radius: .05 }] })]);
  expect(came).toHaveLength(1);
  expect((came![0]![2] - came![0]![0]) * (came![0]![3] - came![0]![1])).toBeLessThan(12 * 12);
});

it('asks again when its light has been filled in, but not for a change of a hundredth', () => {
  const [, dimmer, filled] = seen([[scene(home), 'no'], [scene({ ...home, params: [1.01, 2, 3, 0] }), 'no'], [scene(home), 'yes']]);
  expect(dimmer).toEqual([]);
  expect(filled).toHaveLength(1);
});

it('never asks for more places than the pass takes, and leaves none out', () => {
  const many = Array.from({ length: 20 }, (_, i) => galaxy([4 * (i % 5) - 8, 3 * Math.floor(i / 5) - 5, 20]));
  const [, rects] = seen([scene(home), scene(home, ...many)]);
  expect(rects!.length).toBeLessThanOrEqual(RENEW_RECTS);
  for (const { least } of many) { const x = 480 + 600 * (least[0] + 1) / 20, y = 300 + 600 * (least[1] + 1) / 20; expect(rects!.some(([a, b, c, d]) => x >= a && y >= b && x < c && y < d)).toBe(true); }
});

it('asks for the place of a ball of gas that has come, not for the frame', () => {
  const withGas = (light: number) => { const one = scene(home); one.add({ kind: 'volume', address: 'gas', shape: { type: 'sphere', centreM: [0, 0, 1000], radiusM: 20 }, emissionWm3Sr: [light, light, light], extinctionPerM: [0, 0, 0], scatteringWm3Sr: [0, 0, 0] }); return one; };
  const [, came, same, drifted, brighter] = seen([scene(home), withGas(1), withGas(1.015), withGas(1.025), withGas(2)]);
  expect(came).toHaveLength(1);
  expect((came![0]![2] - came![0]![0]) * (came![0]![3] - came![0]![1])).toBeLessThan(30 * 30);
  expect([same!.length, drifted!.length, brighter!.length]).toEqual([0, 1, 1]);
});

it('sees a galaxy where the picture has it, from an eye away from the middle, and asks for nothing when only the numbers of the frames change', () => {
  const rows = defaultViewRows({ width: 960, height: 600, focalPx: 600 }), stride = rows.length, floats = new Float32Array(2 * stride), eye: Vector3 = [4, -3, -30];
  for (const n of [0, 1]) { floats.set(rows, n * stride); floats.set(eye, n * stride); }
  const flat = { rows: { floats, count: 2, stride }, eye: () => eye } as unknown as FlatView, places = new RenewedPlaces(new Set([1])), ask = (one: LightScene) => rectsOf(places.since(one, flat, () => 'yes'));
  ask(scene(home));
  const at: Vector3 = [6, -1, 10], [rect, ...none] = ask(scene(home, galaxy(at)))!;
  expect(none).toEqual([]);
  const [x, y, z] = sight(flat, 1).camera([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), px = 480 + 600 * x / z, py = 300 + 600 * y / z;
  expect([rect![0] < px, rect![2] > px, rect![1] < py, rect![3] > py, rect![2] - rect![0] < 60]).toEqual([true, true, true, true, true]);
  expect(ask(scene(home, { ...galaxy(at), frame: 1 }))).toEqual([]);
});

it('asks for the place of a galaxy that comes as an even ball before its matter, and again when the matter takes its place', () => {
  const ball = scene(home);
  ball.add({ kind: 'frame-point', address: 'companion', frame: 0, position: [3, 1, 30], unitM: 3e19, radiusM: 3e19, powerW: [1, 1, 1], transparent: true, volumeWhenResolved: true });
  const [, came, still, taken] = seen([scene(home), ball, ball, scene(home, galaxy([3, 1, 30]))]);
  expect([came!.length, still!.length, taken!.length]).toEqual([1, 0, 1]);
  const [left, top, right, bottom] = came![0]!;
  expect([left < 540, right > 540, top < 320, bottom > 320, right - left < 60]).toEqual([true, true, true, true, true]);
});

it('goes on with the rays of a world that gains ground, trees and a second on the clock, and asks only for the place of a body that comes', () => {
  const world = (...volumes: CustomVolumeGiver[]) => Object.assign(scene(...volumes), { surfaceHits: {} as NonNullable<LightScene['surfaceHits']> });
  const places = new RenewedPlaces(new Set([1])), since = (one: LightScene) => places.since(one, undefined, () => 'yes');
  expect(since(scene(home))).toBeUndefined();
  expect(since(world(home))).toBeUndefined();
  expect(since(world(home))).toBe('goes on');
  expect(since(world({ ...home, params: [1.5, 2, 3, 0] }))).toBe('goes on');
  const globe = galaxy([12, 4, 40], 512, { address: 'globe', hookId: 4 });
  const [rect, ...others] = since(world(home, globe)) as readonly (readonly [number, number, number, number])[], x = 480 + 600 * 12 / 40, y = 300 + 600 * 4 / 40;
  expect(others).toEqual([]);
  expect([rect![0] < x, rect![1] < y, rect![2] > x, rect![3] > y, (rect![2] - rect![0]) * (rect![3] - rect![1]) < 50 * 50]).toEqual([true, true, true, true, true]);
  expect(since(world(home, globe))).toBe('goes on');
  expect(since(scene(home, globe))).toBeUndefined();
});

it('asks only for the place of a galaxy that comes behind a world, and not again when its matter grows finer', () => {
  const globe = galaxy([-2, 0, 10], 512, { address: 'globe', hookId: 4 }), world = (...volumes: CustomVolumeGiver[]) => Object.assign(scene(globe, ...volumes), { surfaceHits: {} as NonNullable<LightScene['surfaceHits']> });
  const places = new RenewedPlaces(new Set([1])), since = (one: LightScene) => places.since(one, undefined, () => 'yes');
  expect(since(world())).toBeUndefined();
  for (const found of [since(world(far)), (since(world(galaxy([12, 4, 40], 64))), since(world()))]) {
    expect(found).toHaveLength(1);
    const [left, top, right, bottom] = (found as readonly (readonly number[])[])[0]! as [number, number, number, number], x = 480 + 600 * 12 / 40, y = 300 + 600 * 4 / 40;
    expect([left < x, top < y, right > x, bottom > y, (right - left) * (bottom - top) < 50 * 50]).toEqual([true, true, true, true, true]);
  }
  since(world(far));
  expect(since(world(galaxy([12, 4, 40], 64)))).toBe('goes on');
});

it('goes on while pages of ground add corners to the water round the eye, and asks for the place of the air that comes', () => {
  const water = (corners: number) => galaxy([0, 0, 0], 512, { address: 'world>water', hookId: 3, params: [1, 1, 1, corners], bySurface: true }), air = galaxy([0, 0, 0], 512, { address: 'world/air', hookId: 2 });
  const places = new RenewedPlaces(new Set([1])), since = (one: LightScene) => places.since(one, undefined, () => 'yes');
  expect(since(scene(home))).toBeUndefined();
  expect(since(scene(home, water(45)))).toEqual([[0, 0, 960, 600]]);
  for (const corners of [51, 63, 75, 1933]) expect(since(scene(home, water(corners)))).toEqual([]);
  expect(since(scene(home, water(1933), air))).toEqual([[0, 0, 960, 600]]);
  expect(since(scene(home, water(1940), air))).toEqual([]);
});

it('keeps the light round the eye while smoke only grows older, while its trail is made again with new births, and asks again for a flame that comes or goes and for smoke that comes or goes', () => {
  const R = 6.371e6, up: Vector3 = [0, 0, 1], frame = childFrame(universeFrame(), { id: 'pad', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const puff = (bornS: number): Born => ({ bornS, atM: [0, 0, R + 200], drift: [1, 0, 2], grow: 3, wideM: 20, covers: 1e5, longM: 0, until: -768, burnt: 0, windMS: [0, 0, 0] });
  const trail = (...births: number[]) => packPuffVolume({ born: births.map(puff), up, cellM: 10, untilS: 20 }, R, up);
  const flame = { fromM: [-150, 0, R + 100] as Vector3, toM: [-150, 0, R + 104] as Vector3, radiusM: 1, wSrUm: [1, 2, 3, 4] };
  const air = airHost(), places = new RenewedPlaces(new Set([1])), block = { key: 'air', revision: 1, data: new Float32Array(16) };
  const look = (second: number, volumes: VolumeSpace['volumes'], flames: FlameSpace['flames']) => {
    const space: AirSpace & VolumeSpace & FlameSpace = { cell: [0, 0, 0], frame, volumes, flames, airColumns: [{ address: 'pad', key: 'air', radiusM: R, outerKm: 60, east: [1, 0, 0], up }] };
    const picture = Object.assign(scene(), { surfaceHits: {} as NonNullable<LightScene['surfaceHits']> });
    valueOf(air.giveLight!({ scene: { spaces: [space], volumes: new Map([['air', block]]) }, reading: { eye: { time: steps(second) } } } as unknown as FlatFrame, picture, channels)!);
    return { found: places.since(picture, undefined, () => 'yes'), live: picture.customVolumes[0]!.blocks![3]!, clouds: picture.customVolumes[0]!.blocks![2]! };
  };
  const young = [trail(1)], older = [trail(1, 9)], first = look(10, young, [flame]);
  const later = look(11, young, [flame]);
  expect(later.live.revision).not.toBe(first.live.revision);
  expect([later.found, look(12, young, [{ ...flame, toM: [-150, 0, R + 105] }]).found]).toEqual(['goes on', 'goes on']);
  const again = look(13, older, [flame]);
  expect(again.found).toBe('goes on');
  expect(again.clouds.revision).toBeGreaterThan(later.clouds.revision);
  expect(places.clockRuns(profileMs())).toBe(true);
  for (const changed of [look(14, older, []), look(15, older, [flame]), look(15.5, [], [flame]), look(15.6, older, [flame])]) expect(changed.found).toHaveLength(1);
  expect(look(16, older, [flame]).found).toBe('goes on');
});
