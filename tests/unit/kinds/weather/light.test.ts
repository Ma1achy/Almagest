import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// The light of whole-weather's clouds (core/src/light, from cloud/sky-light as c5066c406 used it) beside its old program, both asked by kinds/weather/core/src/lamp.rs: three heaps under a high and a low sun, a deck of
// drops and one of ice, in two blocks of 16 cells a side. Of each 1490 numbers: passes of the two blocks; at 48 places the stored light, its flow, the clear air's and the depth toward the star; 48 rays.
// The air's own light comes solved (fixtures/weather/whole-earth-light.bin, each of its four bands once): the core gives the same by itself, in a minute and a half.
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; light_table(k: number): void; light_check(k: number, n: number, el: number, az: number, rays: number): void }
const file = (n: string) => readFileSync(new URL(`../../../../src/kinds/weather/${n}`, import.meta.url));
it('lights a cloud as the old program did', () => {
  const c = new WebAssembly.Instance(new WebAssembly.Module(file('weather.wasm')), {}).exports as unknown as Core, old = (() => { const b = readFileSync(new URL('../../../fixtures/weather/lamp-old.bin', import.meta.url)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); })();
  for (const [k, n] of [[0, 'whole-earth-air'], [1, 'whole-drops'], [4, 'whole-earth-light']] as const) { const b = readFileSync(new URL(`../../../fixtures/weather/${n}.bin`, import.meta.url)), at = c.room(b.length / 4); new Uint8Array(c.memory.buffer, at, b.length).set(b); c.light_table(k); }
  ([[0, 40, 100], [0, 6, 200], [1, 35, 180], [2, 22, 10]] as const).forEach(([k, el, az], q) => {
    c.light_check(k, 16, el, az, 48); const got = new Float32Array(c.memory.buffer, c.at(), c.size()).slice(), want = old.subarray(1490 * q, 1490 * (q + 1)); expect(got.length).toBe(1490); expect([got[0], got[1]]).toEqual([want[0], want[1]]);
    let light = 0, rays = 0, off = 0, all = 0; for (let i = 0; i < 48; i++) for (let b = 0; b < 4; b++) { const o = 2 + 23 * i + b, r = 2 + 23 * 48 + 8 * i + b; light = Math.max(light, Math.abs(got[o]! / want[o]! - 1)); rays = Math.max(rays, Math.abs(got[r]! / want[r]! - 1)); off += (got[r]! - want[r]!) ** 2; all += want[r]! ** 2; }
    if (process.env.SHOW) console.log('LIGHT', k, el, light, rays, Math.sqrt(off / all)); expect(light).toBeLessThan(1e-5); 
    // A single ray at a steep edge of cloud makes the last digits larger; all together they are within a hundred thousandth.
    expect(rays).toBeLessThan(1e-4); expect(Math.sqrt(off / all)).toBeLessThan(1e-5); expect(want.some(x => x > 0)).toBe(true);
  });
}, 120000);
