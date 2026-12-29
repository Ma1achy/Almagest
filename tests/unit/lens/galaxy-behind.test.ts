/** The far sky's store as the sky behind a hole: the same names, numbers and order on both sides, and nothing kept without a hole. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { marchCode, SKY_FROM } from '../../../src/photometric/body/hole/layer';
import { behindCode, galaxyBehind } from '../../../src/photometric/lens/galaxy-behind';

const dir = new URL('../../../src/', import.meta.url), read = (f: string) => readFileSync(new URL(f, dir), 'utf8');
const whole = (f: string): string => read(`shaders/photometric/${f}`).replace(/^\/\/ #import \.\/(\S+)$/gm, (_, g: string) => whole(g));

it('declares what the far sky says its readers must, in the order in which it hands them over', () => {
  const said = [...read('shaders/photometric/far-sky-light.wgsl').matchAll(/^\/\/ {3}(var(?:<[^>]+>)? fs_\w+: [^;]+);/gm)].map(m => m[1]), made = [...behindCode('').matchAll(/@binding\((\d+)\) (var[^;]+);/g)];
  expect(said).toHaveLength(5); expect(made.map(m => m[2])).toEqual(said); expect(made.map(m => Number(m[1]))).toEqual([0, 1, 2, 3, 4].map(i => SKY_FROM + i));
});
it('puts the galaxy into the march of the hole, each binding once', () => {
  const code = marchCode(behindCode(whole('far-sky-light.wgsl'))), at = [...code.matchAll(/@group\(0\) @binding\((\d+)\)/g)].map(m => m[1]);
  expect(code).toContain('sky_seen(path, d)'); expect(new Set(at).size).toBe(at.length); expect(marchCode()).not.toContain('fs_view');
});
it('asks for the directions of the bent rays, and is read anew when a tile has come', () => {
  const asked: unknown[][] = [], stats = { frames: 0, tiles: 3, rays: 0, fromStore: 0 }, sky = { stats, reader: () => [], ask: (...a: unknown[]) => { asked.push(a); } } as unknown as Parameters<typeof galaxyBehind>[0], r = galaxyBehind(sky, 'x');
  r.ask('hole', [[0, 0, 1]], 1e-3); expect(asked).toEqual([['hole', [[0, 0, 1]], 1e-3]]); const was = r.stamp(); stats.tiles++; expect(r.stamp()).not.toBe(was);
});
it('is kept only while there is a hole, and the view itself is still marched', () => {
  expect(read('photometric/renderer.ts')).toContain('this.dustVolume.bentRays = !!this.body.scene?.spheres.some(s => s.hole) || readsSky(this.body.scene?.bent);');
  expect(read('photometric/volume/far-sky.ts')).toContain('if (!whole || !draws) return false;'); expect(read('photometric/dust-volume.ts')).toContain('this.pagePieces(cut), this.farSky.on)) return false;');
});
