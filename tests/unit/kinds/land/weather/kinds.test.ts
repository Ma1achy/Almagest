import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { compileWasmFile, loadWasm } from '../../../helpers/wasm';

// source: cloud/whole-weather c5066c406 sites and samples, weather/rust/src/tell.rs with saturation from core/physics/matter/vapour.ts; 54 of the 15702 numbers renewed for the storm roof whose depth follows the storm, weather/rust/src/shapes.rs since 0214f1438.
const read = (n: string) => readFileSync(new URL(`../../../../${n}`, import.meta.url)), WORLDS = ['earth', 'thin', 'thick', 'hot', 'mars', 'titan', 'ammonia'];
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; whole_sky(w: number, s: number): void; whole_layers(w: number, s: number): void; whole_roof(w: number, s: number, x: number, y: number): void }
const wasmUrl = new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url);
const c = loadWasm<Core>(wasmUrl), put = (a: number[]) => { const at = c.room(a.length); new Float32Array(c.memory.buffer, at, a.length).set(a); }, out = () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice();
const old = (() => { const b = read('fixtures/weather/kinds-old.bin'), o: Float32Array[] = []; for (let i = 0; i < b.length;) { const n = b.readUInt32LE(i); o.push(new Float32Array(b.buffer.slice(b.byteOffset + i + 4, b.byteOffset + i + 4 + 4 * n))); i += 4 + 4 * n; } return o; })();
const asks = read('fixtures/weather/kinds.txt').toString().trim().split('\n').map(l => { const [name, world, site, t, at] = l.split('|') as [string, string, string, string, string]; return { name, world: WORLDS.indexOf(world), site: site.split(' ').map(Number), t: Number(t), at: at.split(' ').map(Number) }; });
it('keeps every sky, layer and storm roof at the 40 cloud sites and on six other worlds', () => {
  expect(asks).toHaveLength(46);
  expect(old).toHaveLength(3 * asks.length);
  let cloud = 0;
  asks.forEach((a, i) => {
    const samples = [...a.site, ...a.at];
    const run = [
      () => { put(a.site); c.whole_sky(a.world, a.t); },
      () => { put(samples); c.whole_layers(a.world, a.t); },
      () => { put(samples); c.whole_roof(a.world, a.t, 2, 9); },
    ];
    run.forEach((read, q) => {
      read();
      const got = out();
      expect(got, `${a.name} ${q}`).toEqual(old[3 * i + q]);
      if (q) got.forEach((x, j) => { if (j % 5 < 4 && x > 0) cloud++; });
    });
  });
  expect(cloud).toBeGreaterThan(400);
});

// source: storm offsets in tell.rs and the first later hourly sample above half strength at the original sites in kinds.txt.
it.each([['roll', 31, 1], ['pileus', 33, 38]] as const)('still forms %s at its site after the air has changed', (name, field, hours) => {
  const a = asks.find(s => s.name === name)!;
  const strength = (t: number) => { put(a.site); c.whole_sky(a.world, t); return out()[field]!; };
  expect(strength(a.t)).toBe(0);
  expect(strength(a.t + 3600 * hours)).toBeGreaterThan(0.5);
});
it('asks the browser for nothing, so that all visitors see one sky', () => { expect(WebAssembly.Module.imports(compileWasmFile(wasmUrl))).toEqual([]); });
