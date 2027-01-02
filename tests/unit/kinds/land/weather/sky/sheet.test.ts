import { expect, it } from 'vitest';
import { able, drawNative, runNative } from '../../../../helpers/native';
import { FINE, columnCode, pageWords } from '../../../../../../src/kinds/land/weather/columns/pages';
import { mapCodes } from '../../../../../../src/kinds/land/weather/columns/windows';

it.skipIf(!able)('keeps the vapour of each weather cell through the window at the pole', () => {
  const size = 8, wide = 16;
  const page = new Float32Array(pageWords({ c: [0, 0, 1], half: 60, radiusKm: 6371, size, hours: 48 }));
  expect([...page.slice(4, 7)]).toEqual([0, 1, 0]);
  const window = Uint32Array.of(0, 0, size, 0, 0, 0, wide, wide / 2, 0, 0, wide, wide / 2, 0, 0, 0, 0);
  new Float32Array(window.buffer).set([wide, wide], 12);
  const weather = Float32Array.from({ length: wide * wide / 2 * FINE }, (_, i) => i % FINE + 1);
  const fine = drawNative(mapCodes()['cloud-window'], [page, window, weather, new Float32Array(wide * wide),
    new Float32Array(size * size * FINE), new Float32Array(size * size * 4)], [size, size], 2, 4);
  expect(fine.every((x, i) => Math.abs(x - weather[i]!) < 1e-4)).toBe(true);
});

it.skipIf(!able)('leaves no veil suspended between a low anvil and high ice', () => {
  const code = columnCode().split('struct Tile')[0] + `
@compute @workgroup_size(1) fn roofs(@builtin(global_invocation_id) id: vec3u) {
  let roof = one_sheet(14.0, 9.0, f32(id.x) / 100.0);
  page[2u * id.x] = roof.x;
  page[2u * id.x + 1u] = roof.y;
}`;
  const empty = new Float32Array();
  const roofs = runNative(code, [empty, empty, empty, new Float32Array(202)], 101);
  for (let i = 0; i <= 100; i++) {
    const top = roofs[2 * i]!, keep = roofs[2 * i + 1]!;
    expect(keep < 1e-3 || top > 13.9 || top < 9.1).toBe(true);
  }
  expect([...roofs.slice(0, 2), ...roofs.slice(-2)]).toEqual([14, 1, 9, 1]);
});

it.skipIf(!able)('keeps the grown storms separate from the heap footprint down to small arcs', () => {
  const code = columnCode().split('struct Tile')[0] + `
@compute @workgroup_size(1) fn near_storm(@builtin(global_invocation_id) id: vec3u) {
  page[id.x] = select(0.0, 1.0, storm_held(at_(f32(id.x), 3.5)));
}`;
  const size = 8, radiusKm = 6371;
  const page = new Float32Array(pageWords({
    c: [1, 0, 0], half: 4, radiusKm, size, hours: 48,
    grown: {
      heaps: { c: [1, 0, 0], reachKm: 4, leastKm: 0.035 },
      storms: [-3, 0, 3].map(km => ({ c: [Math.cos(km / radiusKm), Math.sin(km / radiusKm), 0], reachKm: 0.75 })),
    },
  }));
  const empty = new Float32Array();
  const held = runNative(code, [page, empty, empty, new Float32Array(size)], size);
  expect([...held]).toEqual([1, 1, 0, 1, 1, 0, 1, 1]);
});
