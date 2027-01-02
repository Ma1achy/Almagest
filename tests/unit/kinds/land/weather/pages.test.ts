import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadWasm } from '../../../helpers/wasm';

it('groups the cloud ground sources under their module paths', () => {
  const clouds = new URL('../../../../../src/kinds/land/weather/rust/src/clouds/', import.meta.url);
  const modules = readFileSync(new URL('mod.rs', clouds), 'utf8');
  const files = readdirSync(clouds, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.endsWith('.rs'));
  expect(files.length).toBeLessThanOrEqual(12);
  for (const [module, exported] of [['land', 'Land'], ['page', 'Page']]) {
    expect(modules).toContain(`#[path = "ground/${module}.rs"]
mod ${module};`);
    expect(readFileSync(new URL(`ground/${module}.rs`, clouds), 'utf8')).toContain(`pub struct ${exported}`);
    expect(modules).toMatch(new RegExp(`pub use ${module}::(\\{[^}]*\\b)?${exported}\\b`));
  }
});

const read = (n: string) => readFileSync(new URL(`../../../../${n}`, import.meta.url)), N = 1152;
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; whole_plans(w: number, s: number): void; whole_page(w: number, s: number, layer: number, ring: number, from: number, to: number): void }
const c = loadWasm<Core>(new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url));
const skies = read('fixtures/weather/kinds.txt').toString().trim().split('\n').slice(0, 40).map(l => { const p = l.split('|'); return { name: p[0]!, site: p[2]!.split(' ').map(Number), t: Number(p[3]) }; });
const put = (sky: number) => { const { site } = skies[sky]!, at = c.room(12); new Float32Array(c.memory.buffer, at, 12).set(site); };
const plans = skies.map(({ t }, k) => { put(k); c.whole_plans(0, t); const o = new Float32Array(c.memory.buffer, c.at(), c.size()); return Array.from({ length: o.length / 3 }, (_, i) => [...o.subarray(3 * i, 3 * i + 3)] as [layer: number, low: number, high: number]); });
/** One texel as march will read it: foot and top, km, how far inside, the cell's height. */
const texel = (sky: number, layer: number, ring: number, i: number, j: number) => {
  put(sky); c.whole_page(0, skies[sky]!.t, layer, ring, j, j + 1); expect(c.size()).toBe(1.5 * N); const u = new Uint16Array(c.memory.buffer, c.at(), 3 * N), [, low, high] = plans[sky]!.find(p => p[0] === layer)!, a = u[2 * i]!, b = u[2 * i + 1]!, d = u[2 * N + i]!, z = (x: number) => low + (x & 16383) / 16383 * (high - low);
  return [z(a), z(b), -1.5 + (a >> 14 | b >> 14 << 2 | (d & 255) << 4) / 4095 * 4, (d >> 8) / 255];
};
// source: plans-old.bin from Sheet::plan before packing, at the original texel centres and footprints.
it('packs every layer within the quantisation step of its uncompressed plan', () => {
  const b = read('fixtures/weather/plans-old.bin'), old = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), layers = new Set<string>(), worst = [0, 0, 0, 0]; let clear = 0;
  for (let k = 0; k < old.length; k += 10) {
    const [sky, layer, ring, i, j] = old.subarray(k, k + 5) as unknown as [number, number, number, number, number], got = texel(sky, layer, ring, i, j), [, low, high] = plans[sky]!.find(p => p[0] === layer)!, step = [(high - low) / 16383, (high - low) / 16383, 4 / 4095, 1 / 255]; layers.add(`${sky} ${layer}`);
    got.forEach((x, n) => { let want = old[k + 6 + n]!; if (n === 2) { if (want < -1.5 || want > 2.5) clear++; want = Math.min(Math.max(want, -1.5), 2.5); } const d = Math.abs(x - want) / step[n]!; worst[n] = Math.max(worst[n]!, d); });
  }
  if (process.env.SHOW) console.log('PAGES', layers.size, 'layers,', old.length / 10, 'texels; steps off', worst.map(x => x.toFixed(2)).join(' '), '; beyond', clear);
  expect(layers.size).toBe(20); for (const x of worst) expect(x).toBeLessThan(0.6);
});
it('names the layers that have pages, and has none for another', () => {
  expect(plans.map(p => p.length).reduce((a, b) => a + b, 0)).toBe(20); expect(Math.max(...plans.map(p => p.length))).toBe(2); for (const p of plans.flat()) expect(p[2]).toBeGreaterThan(p[1]);
  put(0); c.whole_page(0, skies[0]!.t, 99, 0, 0, 1); expect(c.size()).toBe(0);
});
