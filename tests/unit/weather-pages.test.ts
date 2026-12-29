import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// The pages of whole-weather's layers out of the core (door.rs whole_page), against the plans that the old program made: plans-old.bin, twelve texels a ring of every layer it keeps as pages, in its 40 skies.
// A record: sky, layer, ring, column, row, foot of the layer, then foot, top, how far inside, cell's height.
const read = (n: string) => readFileSync(new URL(`../${n}`, import.meta.url)), N = 1152;
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; whole_page(w: number, s: number, layer: number, ring: number, from: number, to: number): void }
const c = new WebAssembly.Instance(new WebAssembly.Module(read('../src/weather/weather.wasm')), {}).exports as unknown as Core;
const skies = read('fixtures/weather/kinds.txt').toString().trim().split('\n').slice(0, 40).map(l => { const p = l.split('|'); return { name: p[0]!, site: p[2]!.split(' ').map(Number), t: Number(p[3]) }; });
const row = (sky: number, layer: number, ring: number, j: number) => { const { site, t } = skies[sky]!, at = c.room(12); new Float32Array(c.memory.buffer, at, 12).set(site); c.whole_page(0, t, layer, ring, j, j + 1); return new Uint16Array(c.memory.buffer, c.at(), 2 * c.size()).slice(); };
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return (h >> 15 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m / 1024 * 2 ** -14); };
it('makes the pages of a layer as the old program did', () => {
  const b = read('fixtures/weather/plans-old.bin'), old = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), layers = new Set<string>(), off = new Map<string, number>(); let worst = 0, turned = 0;
  for (let k = 0; k < old.length; k += 10) {
    const [sky, layer, ring, i, j, foot] = old.subarray(k, k + 6) as unknown as [number, number, number, number, number, number], got = row(sky, layer, ring, j); expect(got).toHaveLength(4 * N); layers.add(`${sky} ${layer}`);
    // Foot and top are kept from the layer's own foot. A half has 11 bits: a two-thousandth of the number.
    for (let n = 0; n < 4; n++) { const from = n < 2 ? foot : 0, x = half(got[4 * i + n]!), want = old[k + 6 + n]! - from, d = Math.abs(x - want), name = skies[sky]!.name; if (name === 'st') turned = Math.max(turned, d); else worst = Math.max(worst, d / Math.max(Math.abs(want), 0.02)); if (d > 1e-3 * Math.max(Math.abs(want), 0.02)) off.set(name, (off.get(name) ?? 0) + 1); }
  }
  if (process.env.SHOW) console.log('PAGES', layers.size, 'layers,', old.length / 10, 'texels, worst', worst, 'low stratus', turned, 'off', [...off]);
  // Of the low stratus the direction of its rolls differs in the last digit, 101.593407 and 101.593399 degrees: the core has its own sine, the same for every visitor. In 1322 hours its pattern has gone
  // 24600 km from where it began, so that this turns it by some 3 m, and its cells are 630 m wide.
  expect(layers.size).toBe(20); expect(worst).toBeLessThan(1e-3); expect([...off.keys()]).toEqual(['st']); expect(off.get('st')! / 144).toBeLessThan(0.75); expect(turned).toBeLessThan(0.06);
}, 120000);
it('has none where there is no such layer', () => { const { site, t } = skies[0]!, at = c.room(12); new Float32Array(c.memory.buffer, at, 12).set(site); c.whole_page(0, t, 99, 0, 0, 1); expect(c.size()).toBe(0); });
