/** The one buffer of the air (src/photometric/body/air-buffer.ts) with the cloud over an old place and the smoke of a thing in one scene: each finds its own words, whichever comes, changes or goes first. */
import { expect, it, vi } from 'vitest';
import { makeCloud } from '../../../src/land-makers/cloud';
import { AIR_BYTES, AIR_FLOATS } from '../../../src/photometric/body/air';
import { AirBuffer } from '../../../src/photometric/body/air-buffer';
import { FUME_AT, type FumeNow } from '../../../src/photometric/body/fume';
import { freeRetired } from '../../../src/photometric/gpu/retired';

vi.stubGlobal('GPUBufferUsage', { STORAGE: 128, COPY_DST: 8 });
/** A device that keeps what is written. */
function kept() {
  const dev = { createBuffer: ({ size }: { size: number }) => ({ size, bytes: new Uint8Array(size), gone: false, destroy() { this.gone = true; } }), queue: { writeBuffer(b: { bytes: Uint8Array; gone: boolean }, at: number, d: ArrayBufferView) { expect(b.gone).toBe(false); b.bytes.set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), at); } } } as unknown as GPUDevice;
  const air = new AirBuffer(dev, 'air'), bytes = () => (air.buffer as unknown as { bytes: Uint8Array<ArrayBuffer> }).bytes.buffer;
  return { dev, air, /** Where the shader looks for smoke. */ from: () => new Float32Array(bytes(), 4 * AIR_FLOATS, 4)[3]!, store: () => new Uint32Array(bytes(), AIR_BYTES), mist: () => new Float32Array(bytes(), 4 * AIR_FLOATS, 4) };
}
const smoke = (n: number, seed: number): FumeNow => { const head = new Uint32Array(FUME_AT).fill(seed); head[0] = 1; return { head, data: [Uint32Array.from({ length: n }, (_, i) => seed + i)], words: n, key: `${seed}` }; };
const cloud = makeCloud({ site: 'water-falls', sun: [0.5, 0.5, 0.7071] });

it('has cloud and smoke in one scene', () => {
  const k = kept(), gas = { words: cloud.words, version: 1 }, n = cloud.words.length, a = smoke(900, 7), b = smoke(300, 5000), rows = new Float32Array(28).fill(3);
  const both = (f: FumeNow) => { expect(k.from()).toBe(n); expect(k.store().subarray(0, n)).toEqual(cloud.words); expect(k.store().subarray(n, n + FUME_AT)).toEqual(f.head); expect(k.store().subarray(n + FUME_AT, n + FUME_AT + f.words)).toEqual(f.data[0]); };
  // The first picture has neither; the shader reads a count of 0.
  expect(k.air.lay(null, null)).toBe(false); k.air.mist(null); expect([k.from(), k.store()[0]]).toEqual([0, 0]);
  expect(k.air.lay(null, a)).toBe(true); k.air.mist(rows); expect(k.from()).toBe(0); expect(k.store().subarray(FUME_AT, FUME_AT + 900)).toEqual(a.data[0]);
  expect(k.air.lay(gas, a)).toBe(true); k.air.mist(rows); both(a); expect([...k.mist()].slice(0, 3)).toEqual([3, 3, 3]);
  expect(k.air.lay(gas, a)).toBe(false); k.air.mist(null); both(a); expect([...k.mist()].slice(0, 3)).toEqual([0, 0, 0]);
  expect(k.air.lay(gas, b)).toBe(false); k.air.mist(null); both(b);
  // Smoke goes, cloud stays; then the other way round.
  expect(k.air.lay(gas, null)).toBe(false); k.air.mist(null); expect([k.from(), k.store()[n]]).toEqual([n, 0]); expect(k.store().subarray(0, n)).toEqual(cloud.words);
  expect(k.air.lay(gas, b)).toBe(false); k.air.mist(rows); both(b);
  // Pieces of a ring lie between the two.
  const ice = { words: Uint32Array.from({ length: 50 }, (_, i) => 90 + i), version: 1 }; expect(k.air.lay(gas, b, null, ice)).toBe(true); k.air.mist(null); expect(k.from()).toBe(n + 50); expect(k.store().subarray(0, n)).toEqual(cloud.words); expect(k.store().subarray(n, n + 50)).toEqual(ice.words); expect(k.store().subarray(n + 50 + FUME_AT, n + 50 + FUME_AT + 300)).toEqual(b.data[0]);
  expect(k.air.lay(gas, b, null, ice)).toBe(false); expect(k.air.lay(gas, b, null, { ...ice, version: 2 })).toBe(true);
  // And an aurora behind them.
  const sky = { words: Uint32Array.from({ length: 30 }, (_, i) => 700 + i), version: 1 }; expect(k.air.lay(gas, b, sky, ice)).toBe(true); k.air.mist(null); expect([k.from(), k.air.sky]).toEqual([n + 80, n + 51]); expect(k.store().subarray(n, n + 50)).toEqual(ice.words); expect(k.store().subarray(n + 50, n + 80)).toEqual(sky.words); expect(k.store().subarray(n + 80 + FUME_AT, n + 80 + FUME_AT + 300)).toEqual(b.data[0]);
  expect(k.air.lay(null, b)).toBe(true); k.air.mist(null); expect(k.from()).toBe(0); expect(k.store().subarray(FUME_AT, FUME_AT + 300)).toEqual(b.data[0]); freeRetired(k.dev);
});
