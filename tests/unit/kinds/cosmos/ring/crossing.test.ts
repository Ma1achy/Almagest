import { scheduler } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { cross, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import type { RingedSpace } from '../../../../../src/engine/render/volume/rings/gives';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { ARRIVES_S, Passing } from '../../../../../src/engine/run/level/passing';
import { ringWorld } from '../../../../../src/kinds/cosmos/ring/sheets/world';

const R = 6.0268e7, FAR_M = 1.4e12;
const ring = { inner: 1.11 * R, outer: 2.35 * R, depth: 1.1, ice: .93, seed: 7, like: 'saturn' as const, kelvin: 90 };

function planet() {
  const system = childFrame(universeFrame(), { id: 'system', kind: 'system', unitPc: PC_PER_KM / 1000 }), own = childFrame(system, { id: 'planet', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const sphere = { id: 'planet', position: [0, 0, 0], radiusM: R, temperatureK: 90, albedo: .5, gravity: 10, ring } as unknown as Sphere;
  const world = ringWorld({ wake() {} } as never), scene = { frame: system, time: 0n, spheres: [] as Sphere[], detailed: 0 };
  return (eye: Vector3, sun: Vector3, nowS?: number) => {
    const back = unit(eye), right = unit(cross([0, 0, 1], back)), up = cross(back, right), out = new FlatScene(), held = new Set<string>();
    out.volumes.hold = (block: VolumeBlock) => { held.add(block.key); return block.key; };
    const star = { id: 'sun', position: scale(unit(sun), FAR_M), radiusM: 7e8, temperatureK: 5772 } as unknown as Sphere;
    const body: GroundBody = { address: 'a/planet/ring', sphere, system, own, ring: true, distanceM: Math.hypot(...eye) * R,
      view: { eye: scale(eye, R / 1000) as never, axes: [right, up, back] as never, widthPx: 800, heightPx: 600, focalPx: 700 } };
    world.begin!({ passing: nowS === undefined ? undefined : new Passing(nowS) } as never);
    const level = world.levels({ request: { pictureBands: visibleBands }, bodies: { ...scene, spheres: [star, sphere] } } as never).ring!;
    level.flat({ address: 'a/planet/ring/sheets', body } as never, { time: 0n } as never, out, 800, 0);
    const rings = (out.spaces[out.space(own)] as RingedSpace).rings;
    return { late: world.late!, held, sheets: (rings?.sheets ?? []).map(({ rows }) => ({ come: rows.data[4 * 5 + 3]!, near: rows.data[4 * 13 + 2]! ? rows.data[4 * 14 + 3]! : 0, keys: rows.points!.map(({ key }) => key) })) };
  };
}
const settled = async (look: () => ReturnType<ReturnType<typeof planet>>) => {
  for (let i = 0; i < 20_000; i++) { const now = look(); if (now.sheets.length && !now.late.length) return now; await scheduler.yield(); }
  throw new RangeError('The rings never settled');
};

it('keeps the rings whole while the eye goes through their plane', async () => {
  const look = planet(), sun: Vector3 = [1, 0, .45], at = (high: number): Vector3 => [0, -6, high], before = await settled(() => look(at(.3), sun));
  for (let i = 0; i < 600; i++) { look(at(.3), sun); await scheduler.yield(); }
  let last = look(at(.3), sun).held;
  for (let high = .28; high >= -.3; high -= .02) {
    const { sheets, held } = look(at(high), sun);
    expect(sheets.length, `height ${high}`).toBe(before.sheets.length);
    if (Math.abs(high) < .03) for (const { keys } of sheets) for (const key of keys) if (!/common|shine|back|edge/.test(key)) expect(last.has(key), `${key} at ${high}`).toBe(true);
    last = held;
  }
}, 120_000);

it('shows the other face until the new one is made when the eye jumps to the far side', async () => {
  const look = planet(), sun: Vector3 = [1, 0, .45], before = await settled(() => look([0, -4, 4], sun));
  expect(look([0, -4, -4], sun).sheets.length).toBe(before.sheets.length);
  const after = await settled(() => look([0, -4, -4], sun));
  expect(after.sheets[0]!.keys).not.toEqual(before.sheets[0]!.keys);
}, 120_000);

it('keeps the old light of the rings until the new one is made when the sun has moved, and changes starlight and exchanged light once each', async () => {
  const look = planet(), eye: Vector3 = [0, -4, 4], before = await settled(() => look(eye, [1, 0, .45]));
  const exchanged = (key: string) => /(shine|back)$/.test(key), named = (sheets: typeof before.sheets, of: boolean) => sheets.flatMap(({ keys }) => keys.filter(key => exchanged(key) === of)).join();
  const last = [true, false].map(of => named(before.sheets, of)), changes = [0, 0];
  for (let i = 0; i < 20_000; i++) {
    const now = look(eye, [1, 0, .48]);
    expect(now.sheets.map(s => s.keys.length)).toEqual(before.sheets.map(s => s.keys.length));
    [true, false].forEach((of, k) => { const keys = named(now.sheets, of); if (keys !== last[k]) changes[k]!++; last[k] = keys; });
    if (changes[1] && !now.late.length) break;
    await scheduler.yield();
  }
  expect(changes).toEqual([1, 1]);
}, 120_000);

const FRAME_S = 1 / 60, MOST = FRAME_S / ARRIVES_S + 1e-6;
it('lays the rings whole in their starlight as soon as it is made, and adds the light of their planet without taking any away', async () => {
  const look = planet(), sun: Vector3 = [1, 0, .45], seen: { come: number; exchanged: boolean }[] = [];
  for (let i = 0; i < 20_000 && !seen.at(-1)?.exchanged; i++) {
    const { sheets } = look([0, -4, 4], sun, 10 + i * FRAME_S);
    if (sheets.length || seen.length) seen.push({ come: sheets[0]?.come ?? 0, exchanged: !!sheets[0]?.keys.some(key => key.endsWith('shine')) });
    await scheduler.yield();
  }
  expect(seen.at(-1)?.exchanged).toBe(true);
  expect(new Set(seen.map(({ come }) => come))).toEqual(new Set([1]));
}, 120_000);

it('has the ringlets near the eye ready on the other side before it crosses, and lets late ones in without a jump', async () => {
  const look = planet(), sun: Vector3 = [1, 0, .45], at = (high: number): Vector3 => [0, -1.9, high];
  let nowS = 10, was = 0, seen = false;
  const step = async (high: number) => {
    const { sheets } = look(at(high), sun, nowS += FRAME_S), near = (sheets[0]?.near ?? 0) * (sheets[0]?.come ?? 0);
    if (near > was) expect(near - was, `height ${high}`).toBeLessThanOrEqual(2 * MOST);
    was = near;
    seen ||= near === 1;
    await scheduler.yield();
    return near;
  };
  for (let i = 0; i < 20_000 && !seen; i++) await step(.02);
  expect(seen).toBe(true);
  for (let i = 0; i < 2000; i++) await step(.02);
  for (const high of [.015, .01, .005, -.005, -.01, -.015]) expect(await step(high), `height ${high}`).toBe(1);
}, 120_000);
