import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWasm } from '../../../helpers/wasm';

// The light of whole-weather's clouds (core/src/light, from cloud/sky-light as c5066c406 used it) beside its old program, both asked by kinds/land/weather/rust/src/lamp.rs: three heaps under a high and a low sun, a deck of
// drops and one of ice, in two blocks of 16 cells a side. Of each 1490 numbers: passes of the two blocks; at 48 places the stored light, its flow, the clear air's and the depth toward the star; 48 rays.
// source: its 48 rays are those of today's core since c2cfa91ed, ecf3a86e7 and ddfd687d5; with the changes of these three taken back in the source, every ray meets its old number within the limits below. The stored light is the old one.
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; light_table(k: number): void; light_check(k: number, n: number, el: number, az: number, rays: number): void }
it('lights a cloud as the old program did', () => {
  const c = loadWasm<Core>(new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url)), old = (() => { const b = readFileSync(new URL('../../../../fixtures/weather/lamp-old.bin', import.meta.url)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })();
  for (const [k, n] of [[0, 'whole-earth-air'], [1, 'whole-drops'], [4, 'whole-earth-light']] as const) { const b = readFileSync(new URL(`../../../../fixtures/weather/${n}.bin`, import.meta.url)), at = c.room(b.length / 4); new Uint8Array(c.memory.buffer, at, b.length).set(b); c.light_table(k); }
  ([[0, 40, 100], [0, 6, 200], [1, 35, 180], [2, 22, 10]] as const).forEach(([k, el, az], q) => {
    c.light_check(k, 16, el, az, 48); const got = new Float32Array(c.memory.buffer, c.at(), c.size()).slice(), want = old.subarray(1490 * q, 1490 * (q + 1)); expect(got.length).toBe(1490); expect([got[0], got[1]]).toEqual([want[0], want[1]]);
    let light = 0, rays = 0, off = 0, all = 0; for (let i = 0; i < 48; i++) for (let b = 0; b < 4; b++) { const o = 2 + 23 * i + b, r = 2 + 23 * 48 + 8 * i + b; light = Math.max(light, Math.abs(got[o]! / want[o]! - 1)); rays = Math.max(rays, Math.abs(got[r]! / want[r]! - 1)); off += (got[r]! - want[r]!) ** 2; all += want[r]! ** 2; }
    if (process.env.SHOW) console.log('LIGHT', k, el, light, rays, Math.sqrt(off / all)); expect(light).toBeLessThan(1e-5); 
    expect(rays).toBeLessThan(1e-4); expect(Math.sqrt(off / all)).toBeLessThan(1e-5); expect(want.some(x => x > 0)).toBe(true);
  });
});
