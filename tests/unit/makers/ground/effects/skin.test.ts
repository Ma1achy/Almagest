/** The moving lava under the embers (makers/land/lava-places/skin.ts), against the old program's own ground (cloud/planet-effects, places.rs, flow). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeEffect } from '../../../../../src/makers/ground/effects/grid';
import { skinAt, skinLights } from '../../../../../src/makers/land/lava-places/skin';

const old = (JSON.parse(readFileSync(new URL('../../../../fixtures/effects-skin.json', import.meta.url), 'utf8')) as { at: number[][] }).at;
it('has the old heights, colours and heats', () => {
  const off = [0, 0, 0, 0, 0], one = { z: 0, c: [0, 0, 0] as [number, number, number], a: 0, glass: 0, kelvin: 0 };
  for (const [x, y, fp, z, r, g, b, a, glass, kelvin] of old as [number, number, number, number, number, number, number, number, number, number][]) { skinAt(x, y, fp, one); [Math.abs(one.z - z), Math.max(Math.abs(one.c[0] - r), Math.abs(one.c[1] - g), Math.abs(one.c[2] - b)), Math.abs(one.a - a), Math.abs(one.glass - glass), Math.abs(one.kelvin - kelvin)].forEach((d, i) => { off[i] = Math.max(off[i]!, d); }); }
  console.log('off by at most: m, colour, dullness, glass, K', off.map(q => q.toPrecision(2)).join(' '), 'of', old.length, 'places,', old.filter(q => q[9]! > 0).length, 'hot');
  expect(off[0]).toBeLessThan(0.002); expect(off[1]).toBeLessThan(1e-3); expect(off[2]).toBeLessThan(1e-3); expect(off[3]).toBeLessThan(1e-3); expect(off[4]).toBeLessThan(5);
});
it('lights itself', () => { const l = skinLights([0, 0, 1]); expect(l.length % 10).toBe(0); expect(l.length).toBeGreaterThan(1000); expect(l.every(Number.isFinite)).toBe(true); console.log(l.length / 10, 'lights, first', [...l.subarray(0, 10)].map(x => x.toPrecision(3)).join(' ')); }, 60000);
it('has fume lit by its melt, sparks from its seams and ash over it', () => {
  const m = makeEffect('lava-embers'), f = new Float32Array(m.words.buffer), at = m.words[20]!, words = m.words.subarray(at, at + 64 * 64 * 8), much = (i: number, j: number, k: number) => 48 * (words[(k * 64 + j) * 64 + i]! & 65535) / 65535 - 44;
  expect(m.bodies.map(b => b.law)).toEqual(['damp', 'fume', 'loose']); expect(m.words[18]).toBe(27); expect(m.glow).toBe(m.words[21]); expect(f[16]).toBeGreaterThan(4);
  // Brighter low over the tongue than high up beside it.
  expect(much(32, 34, 0)).toBeGreaterThan(much(2, 2, 7) + 2); expect(m.loose).toBeGreaterThan(1000); console.log('pieces', m.loose, 'light over the eye, logarithm', much(32, 32, 0).toFixed(1), 'far off', much(2, 2, 7).toFixed(1));
}, 120000);
