import { expect, it } from 'vitest';
import { SKY_FROM } from '../../../../../../src/engine/render/light/lens/sky/reader';
import { behindCode, galaxyBehind } from '../../../../../../src/engine/render/light/lens/sky/galaxy-behind';


it('declares what the far sky says its readers must, in the order in which it hands them over', () => {
  const said = [
    'var<uniform> fs_view: FsView',
    'var fs_light: texture_2d_array<f32>',
    'var fs_dist: texture_2d_array<f32>',
    'var<storage, read> fs_map: array<vec2u>',
    'var<storage, read> fs_eye: array<vec4f>'
  ],
    made = [...behindCode('').matchAll(/@binding\((\d+)\) (var[^;]+);/g)];
  expect(made.map(m => m[2])).toEqual(said); expect(made.map(m => Number(m[1]))).toEqual([0, 1, 2, 3, 4].map(i => SKY_FROM + i));
});
it('asks for the directions of the bent rays, and is read anew when a tile has come', () => {
  const asked: unknown[][] = [], stats = { tiles: 3, lists: 0 }, sky = { stats, reader: () => [], ask: (...a: unknown[]) => { asked.push(a); } }, r = galaxyBehind(sky, 'x');
  r.ask('hole', [[0, 0, 1]], 1e-3); expect(asked).toEqual([['hole', [[0, 0, 1]], 1e-3]]); const was = r.stamp(); stats.tiles++; expect(r.stamp()).not.toBe(was);
});
