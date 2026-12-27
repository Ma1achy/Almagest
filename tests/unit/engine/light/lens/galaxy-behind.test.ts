import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SKY_FROM } from '../../../../../src/engine/light/lens/sky/reader';
import { behindCode, galaxyBehind } from '../../../../../src/engine/light/lens/sky/galaxy-behind';

const dir = new URL('../../../../../src/', import.meta.url), read = (f: string) => readFileSync(new URL(f, dir), 'utf8');

it('declares what the far sky says its readers must, in the order in which it hands them over', () => {
  const said = [...read('engine/volume/shaders/far-sky-light.wgsl').matchAll(/^\/\/ {3}(var(?:<[^>]+>)? fs_\w+: [^;]+);/gm)].map(m => m[1]), made = [...behindCode('').matchAll(/@binding\((\d+)\) (var[^;]+);/g)];
  expect(said).toHaveLength(5); expect(made.map(m => m[2])).toEqual(said); expect(made.map(m => Number(m[1]))).toEqual([0, 1, 2, 3, 4].map(i => SKY_FROM + i));
});
it('asks for the directions of the bent rays, and is read anew when a tile has come', () => {
  const asked: unknown[][] = [], stats = { frames: 0, tiles: 3, rays: 0, fromStore: 0 }, sky = { stats, reader: () => [], ask: (...a: unknown[]) => { asked.push(a); } } as unknown as Parameters<typeof galaxyBehind>[0], r = galaxyBehind(sky, 'x');
  r.ask('hole', [[0, 0, 1]], 1e-3); expect(asked).toEqual([['hole', [[0, 0, 1]], 1e-3]]); const was = r.stamp(); stats.tiles++; expect(r.stamp()).not.toBe(was);
});
