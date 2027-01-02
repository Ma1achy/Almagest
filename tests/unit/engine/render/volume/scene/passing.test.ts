import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../../src/core/physics/matter/substances/paint';
import { succeeded } from '../../../../../../src/core/result';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../../src/engine/render/picture/contract';
import { galaxyScene, packNebulaPoints, type MarchFrom } from '../../../../../../src/engine/render/picture/galaxy';
import { NEBULA_POINT_FLOATS } from '../../../../../../src/engine/render/volume/nebulae/points';
import { GalaxyNebulae, type NebulaeSeen } from '../../../../../../src/engine/render/volume/scene/nebulae';
import { Looks } from '../../../../../../src/engine/render/volume/scene/passing';
import { ARRIVES_S, isUnderWay, Passing } from '../../../../../../src/engine/run/level/passing';
import type { GalaxyLight } from '../../../../../../src/engine/render/volume/scene/radiance';
import { NONE } from '../../../../../../src/universe/common';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../../names/value';

const FRAME_S = 1 / 60, channels = valueOf(channelsOf(visibleBands));

it('hands the light from look to look without losing or adding any, and turns back from where it is', () => {
  const handed = new Looks(), clock = new Passing();
  let held = 0;
  const way = ['a', 'a', 'b', 'a', undefined, 'c'] as const, before = new Map<string, number>();
  for (const look of way) for (let frame = 0; frame < 20; frame++) {
    const looks = handed.take(new Map(look ? [['one', look]] : []), clock.frame(clock.nowS + FRAME_S)).get('one') ?? new Map<string, number>();
    const sum = [...looks.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBeLessThan(1 + 1e-9);
    if (look) expect(sum).toBeGreaterThanOrEqual(held - 1e-9);
    expect(isUnderWay(clock)).toBe(handed.moves);
    for (const name of new Set([...looks.keys(), ...before.keys()])) expect(Math.abs((looks.get(name) ?? 0) - (before.get(name) ?? 0))).toBeLessThan(1.01 * FRAME_S / ARRIVES_S);
    held = sum;
    before.clear();
    for (const [name, share] of looks) before.set(name, share);
  }
});

const sums = ({ points, drawn }: NebulaeSeen, count: number) => {
  const packed = packNebulaPoints(points, channels, 1, 0), light = new Map<string, number>();
  const whole = packed.data[11]! > 0 ? 1 / (4 * Math.PI) : 1 / (4 * Math.PI);
  for (let i = 0; i < points.count; i++) light.set(String(i % count), (light.get(String(i % count)) ?? 0) + packed.data[12 * i + 11]! / whole * points.rows[NEBULA_POINT_FLOATS * i + 4]!);
  for (const { address, share = 1 } of drawn?.list ?? []) light.set(address, (light.get(address) ?? 0) + share * 1);
  return light;
};

it('keeps the light of every nebula while it gets its form, a finer one, and loses it, and keeps a form in view when one turns', async () => {
  const frames = flightFrames(1), frame = frames.scene, asked: { side: number; name: string; give(): void }[] = [];
  const clock = new Passing();
  const children = [0, 1].map(i => ({ address: String(i), atPc: [i, 0, -100], radiusPc: 1, seed: 7 + i, hAlphaErgPerS: 1e36, ionisingPhotonsPerS: 1e49 }));
  const shape = { form: 2, widest: 1, meanPc: 1, holds: 1, edge: [0, 0, 0], thinCm3: 1, ageMyr: 1, eddyKmS: 1, craftedAt: 0 };
  const queue = { request: (_: unknown, job: string, wish: { side: number; nebula: { address: string } }) => job === 'stir' ? Promise.resolve({ words: new Uint32Array(4) })
    : job === 'front' ? new Promise(resolve => { asked.push({ side: wish.side, name: wish.nebula.address, give: () => resolve({ result: succeeded({ ...shape, n: wish.side, texels: new Uint32Array(4) }) }) }); }) : new Promise(() => {}) };
  const nebulae = new GalaxyNebulae({ seed: 1, how: NONE } as never, () => {}, queue as never), camera = { width: 960, height: 600, inclDeg: 90, azimDeg: 0, mode: 'fly', flyPos: [0, 0, 0], flyQuat: [0, 0, 0, 1] };
  let was: Map<string, number> | undefined, whole = 0;
  const look = async (radiusPx: number, count: number) => {
    let seen: NebulaeSeen | undefined;
    for (let i = 0; i < count; i++) {
      const eye = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, time: 0n, frames, passing: clock.frame(clock.nowS + FRAME_S), focalPx: 100 * radiusPx };
      seen = nebulae.of({ address: 'galaxy', galaxy: { frame }, radiusM: 1e3, distanceM: 1, camera } as never, eye as never, children as never, 0, channels, 'bands', frame);
      const points = { ...seen.points, rows: seen.points.rows.slice() };
      for (let n = 0; n < points.count; n++) points.rows[NEBULA_POINT_FLOATS * n + 4] = 1;
      const light = sums({ ...seen, points }, children.length);
      for (const [name, sum] of light) expect(sum, `${name} at ${clock.nowS}`).toBeCloseTo(1, 5);
      was = light;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return seen!;
  };
  await look(20, 3);
  expect(asked.map(({ side }) => side)).toEqual([64, 64]);
  asked.splice(0).forEach(({ give }) => give());
  const passes = await look(20, 10);
  expect(passes.drawn!.list).toHaveLength(2);
  expect(passes.drawn!.list[0]!.share).toBeGreaterThan(0);
  expect(passes.drawn!.list[0]!.share).toBeLessThan(1);
  const stands = await look(20, 40);
  for (const { share } of stands.drawn!.list) expect(share).toBeCloseTo(1, 9);
  whole = was!.size;
  expect(whole).toBe(2);
  await look(90, 2);
  asked.splice(0).forEach(({ give }) => give());
  const both = await look(90, 10);
  expect(both.drawn!.list.length).toBe(4);
  const finer = await look(90, 40);
  expect(finer.drawn!.list.map(({ shape: front }) => front!.n)).toEqual([128, 128]);
  const back = await look(30, 40);
  expect(back.drawn!.list.map(({ shape: front }) => front!.n)).toEqual([128, 128]);
  expect(asked).toHaveLength(0);
});

it('gives a nebula whose map finds no room back to its dot', () => {
  const scene = new LightScene({ width: 32, height: 32, focalPx: 32 }, visibleBands, channels), block = (key: string) => ({ key, revision: 0, data: new Float32Array(400) });
  const march = { observed: {}, colours: { of: () => block('colour'), knotsOf: () => undefined }, shelf: { get: block }, room: { left: 300, nebulae: 0 } } as unknown as MarchFrom;
  const regions = { key: 'dots', count: 1, rows: Float32Array.of(1, 2, 3, 1, 5, 6, 7), takenW: [0, 0, 0], dark: [0] };
  const nebulae = { key: 'n', list: [{ address: 'one', map: 'map', dot: 0, at: [0, 0, 0], radius: 1 }] };
  valueOf(galaxyScene(scene, { address: 'a', watts: [1, 2, 3], regions, nebulae, parts: [{ matter: 'm', tree: 't', frame: 0, unitPc: 1, radius: 1, lum: 1 }] } as unknown as GalaxyLight, 1, 0, [0, 0, 0], march));
  const given = scene.framePointBatches.flatMap(({ count, data }) => Array.from({ length: count }, (_, i) => data[12 * i + 11]! > 0 ? [...data.subarray(12 * i + 4, 12 * i + 7)] : []));
  expect(given.filter(row => row.length)).toEqual([[5, 6, 7]]);
});
