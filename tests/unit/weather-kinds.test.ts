import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';

// Every kind of cloud of cloud/whole-weather c5066c406 out of the core: at the 40 places and moments that its own finder picked for its pictures, and on six other worlds. kinds-old.bin holds what the old
// program said there, built with kinds/weather/core/src/tell.rs: the sky as numbers, its layers at 24 places in and round them, and a storm's roof at the same.
const read = (n: string) => readFileSync(new URL(`../${n}`, import.meta.url)), src = (n: string) => read(`../src/kinds/weather/core/src/${n}.rs`), WORLDS = ['earth', 'thin', 'thick', 'hot', 'mars', 'titan', 'ammonia'];
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; whole_sky(w: number, s: number): void; whole_layers(w: number, s: number): void; whole_roof(w: number, s: number, x: number, y: number): void }
const file = new WebAssembly.Module(read('../src/kinds/weather/weather.wasm')), c = new WebAssembly.Instance(file, {}).exports as unknown as Core, put = (a: number[]) => { const at = c.room(a.length); new Float32Array(c.memory.buffer, at, a.length).set(a); }, out = () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice();
const old = (() => { const b = read('fixtures/weather/kinds-old.bin'), o: Float32Array[] = []; for (let i = 0; i < b.length;) { const n = b.readUInt32LE(i); o.push(new Float32Array(b.buffer.slice(b.byteOffset + i + 4, b.byteOffset + i + 4 + 4 * n))); i += 4 + 4 * n; } return o; })();
const asks = read('fixtures/weather/kinds.txt').toString().trim().split('\n').map(l => { const [name, world, site, t, at] = l.split('|') as [string, string, string, string, string]; return { name, world: WORLDS.indexOf(world), site: site.split(' ').map(Number), t: Number(t), at: at.split(' ').map(Number) }; });
it('reads the 40 kinds of cloud out of the air as the old program did', () => {
  let same = 0, all = 0, cloud = 0; const far: string[] = []; expect(asks).toHaveLength(46); expect(old).toHaveLength(3 * 46);
  asks.forEach((a, i) => {
    const run = [() => { put(a.site); c.whole_sky(a.world, a.t); }, () => { put([...a.site, ...a.at]); c.whole_layers(a.world, a.t); }, () => { put([...a.site, ...a.at]); c.whole_roof(a.world, a.t, 2, 9); }];
    run.forEach((f, q) => { f(); const got = out(), want = old[3 * i + q]!; expect(got.length, `${a.name} ${q}`).toBe(want.length); got.forEach((x, j) => { all++; if (Object.is(x, want[j])) same++; else if (Math.abs(x - want[j]!) > 2e-3 * Math.max(Math.abs(want[j]!), 1e-3)) far.push(`${a.name} ${q}`); if (q && j % 5 < 4 && x > 0) cloud++; }); });
  });
  if (process.env.SHOW) console.log('KINDS', same, 'of', all, 'the same; more than .2 % off:', far.join(', '), '; cloud', cloud);
  // Built for this machine the core has every bit of the old program. The file holds its own sine and cosine, the same for every visitor; those of the machine that ran the old program differ from them
  // in the last digit, which steep edges of cloud make larger:
  // five numbers of the one low stratus, by up to a tenth. The skies themselves have none.
  expect(same / all).toBeGreaterThan(0.995); expect(far).toHaveLength(5); expect(new Set(far)).toEqual(new Set(['st 1'])); expect(cloud).toBeGreaterThan(400);
});
it('asks the browser for nothing, so that all visitors see one sky', () => { expect(WebAssembly.Module.imports(file)).toEqual([]); });
it('are the old files: whoever changes one changes the pictures', () => {
  const hash = createHash('sha256'); for (const n of ['state', 'kinds', 'shapes', 'ground']) hash.update(src(n)); expect(hash.digest('hex').slice(0, 12)).toBe('7d24876f8b97');
});
