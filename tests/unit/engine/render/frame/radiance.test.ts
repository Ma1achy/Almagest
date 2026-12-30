import { expect, it } from 'vitest';
import { LightRay, type Contribution } from '../../../../../src/engine/render/picture/ray';
import { Picture, pixelSr } from '../../../../../src/engine/render/picture/target';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';

const lights: Contribution[] = [
  { kind: 'surface', address: 'moon', distanceM: 5, radianceWm2Sr: [3, 4, 5], transmission: [0, 0, 0] },
  { kind: 'far', address: 'galaxy', radianceWm2Sr: [1e20, 1e20, 1e20] },
  { kind: 'volume', address: 'mist', fromM: 1, toM: 7, extinctionPerM: [1, 0, 2], emissionWm3Sr: [2, 1, 0] },
  { kind: 'volume', address: 'dust', fromM: 2, toM: 4, extinctionPerM: [1, 0, 0], emissionWm3Sr: [2, 0, 0] },
  { kind: 'point', address: 'star', distanceM: 3, irradianceWm2: [1, 1, 1], coverage: 0 },
];

it('splits overlapping media at a point and clips both emission and extinction at the first solid', () => {
  const see = (list: Contribution[]) => {
    const ray = new LightRay(.25);
    for (const source of list) ray.add(source);
    return ray.resolve();
  };
  const ray = see(lights);
  expect(see([...lights].reverse()).radianceWm2Sr).toEqual(ray.radianceWm2Sr);
  expect(ray.radianceWm2Sr[0]).toBeCloseTo(2 + Math.exp(-6) + 4 * Math.exp(-3), 12);
  expect(ray.radianceWm2Sr[1]).toBe(12);
  expect(ray.radianceWm2Sr[2]).toBeCloseTo(5 * Math.exp(-8) + 4 * Math.exp(-4), 12);
  expect(ray.samples).toBe(8);
  expect(ray.depthM).toBe(1);
  const ground = see([...lights, { kind: 'surface', address: 'bed', distanceM: .5,
    radianceWm2Sr: [1, 0, 0], transmission: [0, 0, 0], motionPx: [2, -1] }]);
  expect(ground.radianceWm2Sr).toEqual([1, 0, 0]);
  expect(ground.motionPx).toEqual([2, -1]);
  expect(ground.samples).toBe(1);
});

it('passes the share of a thin surface, counts both unresolved points and preserves faint volumes', () => {
  const ray = new LightRay(.5);
  ray.add({ kind: 'volume', address: 'air', fromM: 0, toM: 2, extinctionPerM: [1e-22, 0, 0], emissionWm3Sr: [1e-22, 0, 0] });
  ray.add({ kind: 'surface', address: 'ice', distanceM: 3, radianceWm2Sr: [0, 1, 0], transmission: [0, .5, 1] });
  for (const address of ['a', 'b']) ray.add({ kind: 'point', address, distanceM: 10, irradianceWm2: [1, 2, 2], coverage: 0 });
  ray.add({ kind: 'far', address: 'web', radianceWm2Sr: [1, 1, 1] });
  expect(ray.resolve().radianceWm2Sr).toEqual([2e-22, 5.5, 9]);
  expect(() => ray.add({ kind: 'volume', address: 'bad', fromM: 1, toM: 0, extinctionPerM: [1, 0, 0], emissionWm3Sr: [1, 1, 1] })).toThrow(/positive length/);
});

it('publishes whole pictures only and keeps the same bits across work budgets and tile edges', () => {
  const view = { width: 33, height: 17, focalPx: 16 };
  const make = () => {
    const picture = new Picture(view, visibleBands);
    picture.add(ray => ray.add({ kind: 'far', address: 'background', radianceWm2Sr: [1e-26, 1, 1e26] }));
    picture.add(ray => lights.forEach(source => ray.add(source)), { left: 15, right: 17, top: 15, bottom: 17 });
    return picture;
  };
  const slow = make();
  expect(slow.advance(1)).toBeUndefined();
  const result = slow.advance(Infinity)!;
  expect(result).toEqual(make().advance(Infinity));
  expect(result.samples.filter(n => n === 8)).toHaveLength(4);
  expect(result.radianceWm2Sr[0]).toBe(Math.fround(1e-26));
  expect(result.radianceWm2Sr[2]).toBe(Math.fround(1e26));
  const cube = { width: 16, height: 16, focalPx: 8 };
  let total = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) total += pixelSr(cube, x, y);
  expect(total * 6).toBeCloseTo(4 * Math.PI, 12);
});

it('reads one exposure after addition, preserves the target and passes a refused sensor through', async () => {
  const { record, neutral } = await import('../../../../../src/engine/render/picture/camera');
  const frame = new Picture({ width: 3, height: 1, focalPx: 3 }, visibleBands);
  frame.add((ray, x) => ray.add({ kind: 'far', address: 'sky', radianceWm2Sr: [x, x, x] }));
  const scene = frame.advance(Infinity)!;
  const screen = record(scene, neutral, { gain: 1 });
  expect(screen.ok && screen.value.exposure.referenceWm2Sr).toBe(1);
  if (!screen.ok) return expect.fail(screen.error.kind);
  const { rgba } = screen.value;
  expect(rgba.slice(0, 4)).toEqual(new Uint8Array([0, 0, 0, 255]));
  expect(rgba[4]).toBe(rgba[6]);
  expect(rgba[8]).toBeGreaterThan(rgba[4]!);
  expect(scene.radianceWm2Sr[8]).toBe(2);
  const error = { kind: 'part-not-in-yet', what: 'sensor' } as const;
  expect(record(scene, { ...neutral, sensor: () => ({ ok: false, error }) }, { gain: 1 })).toEqual({ ok: false, error });
});

it('uses the actual frequency window to convert nanomaggies and rejects an empty band', async () => {
  const { channelsOf, inWatts } = await import('../../../../../src/engine/render/picture/bands');
  const { W_M2_HZ_PER_NMGY } = await import('../../../../../src/core/physics/light/planck');
  const result = channelsOf(visibleBands);
  if (!result.ok) return expect.fail(result.error.kind);
  const { band } = result.value.windows[0]!;
  expect(inWatts(result.value, [1, 2, 3])[0]).toBe((band.nuHiHz - band.nuLoHz) * W_M2_HZ_PER_NMGY);
  expect(channelsOf({ ...visibleBands, widths: [0] })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});
