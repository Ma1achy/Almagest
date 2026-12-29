import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { pageWords } from '../../src/weather/columns/pass';
import { openState, packState, WEATHER_MAKER, Weather } from '../../src/weather/core';
import { spanCount, WORDS } from '../../src/weather/march/sky';

const file = readFileSync(new URL('../../src/weather/weather.wasm', import.meta.url)), src = (n: string) => readFileSync(new URL(`../../src/weather/core/src/${n}.rs`, import.meta.url));
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; begin(world: number, nx: number, days: number, seed: number): void; run(steps: number): number; spin(steps: number): number; wake(world: number, nx: number, days: number): void; sky(world: number, cells: number, w: number, hours: number): void; fine(): void; columns(x: number, y: number, z: number, half: number, size: number, j0: number, j1: number): void }
/** Land with one round continent: height m, relief, two numbers, rain, one more. */
const land = (() => { const w = 32, o = new Float32Array(w * w / 2 * 6); for (let y = 0; y < w / 2; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 6; o[i] = Math.hypot(x - 10, y - 8) < 4 ? 600 : -3000; o[i + 3] = 1; } return o; })();
function made() {
  const c = new WebAssembly.Instance(new WebAssembly.Module(file), {}).exports as unknown as Core, put = (a: Float32Array) => { const at = c.room(a.length); new Float32Array(c.memory.buffer, at, a.length).set(a); }, out = () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice();
  put(land); c.begin(0, 32, 1, 1); let k = 0; while (c.run(20) < 1) if (++k > 5000) throw new Error('the climate does not end');
  const state = out(), all = new Float32Array(state.length + land.length); all.set(state); all.set(land, state.length); put(all); c.sky(0, 32, 64, 48); c.fine();
  const fine = out(); c.columns(1, 0, 0, 400, 32, 0, 32); return { state, fine, columns: out() };
}
it('the makers of cloud/planet-clouds-4 run from land to columns of cloud, the same each time', () => {
  const a = made(), b = made(), n2 = 32 * 32 / 2;
  expect(a.state).toHaveLength(1 + 7 * n2 + 17 * 6 * 9 * n2); expect(a.fine).toHaveLength(64 * 32 * 37); expect(a.columns).toHaveLength(32 * 32 * 24);
  for (const x of [a.state, a.fine, a.columns]) expect(x.every(Number.isFinite)).toBe(true);
  expect(Buffer.from(a.columns.buffer).equals(Buffer.from(b.columns.buffer))).toBe(true);
  // Every layer's top lies over its base.
  for (let i = 0; i < 32 * 32; i++) for (const l of [0, 3, 6, 12]) expect(a.columns[24 * i + l + 1]!).toBeGreaterThanOrEqual(a.columns[24 * i + l]!);
}, 120000);
it('a climate goes on from its shipped state with the same bits', () => {
  const start = () => { const c = new WebAssembly.Instance(new WebAssembly.Module(file), {}).exports as unknown as Core; return { c, put: (a: Float32Array) => { const at = c.room(a.length); new Float32Array(c.memory.buffer, at, a.length).set(a); }, out: () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice() }; };
  const end = (f: (n: number) => number) => { let k = 0; while (f(20) < 1) if (++k > 5000) throw new Error('the climate does not end'); };
  const whole = start(); whole.put(land); whole.c.begin(0, 32, 2, 1); end(n => whole.c.run(n));
  const first = start(); first.put(land); first.c.begin(0, 32, 2, 1); end(n => first.c.spin(n)); const state = first.out();
  const then = start(); then.put(state); then.c.wake(0, 32, 2); end(n => then.c.run(n));
  expect(state).toHaveLength(2 + (4 * 9 + 8) * 32 * 16); expect(Buffer.from(then.out().buffer).equals(Buffer.from(whole.out().buffer))).toBe(true);
}, 120000);
/** What was added to grow.rs: the door of the towers reads a finished block and makes nothing; `stand` is held against `build` in weather-bricks.test.ts. */
const NEW = `    /// Levels k0 to k1, two numbers a cell; and the foot under each column: for the chip.
    pub fn cells(&self, k0: usize, k1: usize) -> &[[f32; 2]] { &self.d[k0 * self.nx * self.nx..k1 * self.nx * self.nx] }
    pub fn feet(&self) -> &[f32] { &self.foot }
    /// A block without its cells: the puffs that \`build\` joins, in its order, and the foot under each column. stock.rs pours bricks from them; its test holds them against \`build\`.
    pub fn stand(c: V, r: f64, half: f64, nx: usize, top: f64, clouds: &[Seed], clock: f64) -> (Vox, Vec<Puff>) { let (e, n) = frame(c); let cell = 2.0 * half / nx as f64; let nz = (top / cell).ceil() as usize + 1; let mut v = Vox { c, e, n, r, half, nx, nz, cell, d: vec![], foot: vec![], puffs: 0 }; let puffs = v.puffs_of(clouds, clock); v.puffs = puffs.len(); v.foot = v.feet_of(&puffs); (v, puffs) }
    /// Every puff of these clouds, in the order in which they are joined; east and north of the block's middle.
    fn puffs_of(&self, clouds: &[Seed], clock: f64) -> Vec<Puff> { let cell = self.cell;
        let lists: Vec<std::sync::Mutex<Vec<Puff>>> = clouds.iter().map(|_| std::sync::Mutex::new(vec![])).collect();
        par(clouds.len(), |i| { let s = &clouds[i]; let mut a = vec![]; thermals(s, &mut a); if s.kind == 1 { skirts(s, &mut a); collar(s, &mut a) } let (x, y) = self.xy(s.d); let big = s.kind == 1; for q in a.iter_mut() { q.p[0] += x; q.p[1] += y; }
            // three generations of lobes, down to the size of a voxel
            let mut from = 0; let mut all = a; let turn = if big { 2.4 } else { 7.0 }; for g in 0..3 { let to = all.len(); let mut more = vec![]; for j in from..to { let q = all[j]; if q.r > 2.4 * cell as f32 && q.dry < 0.9 && q.q > 0.5 { lobes(&q, hash(j as i32, s.id as i32, g, 5), (clock * turn * (1.0 + g as f64)).fract() as f32, &mut more); } } if more.len() > 400_000 { break } from = to; all.extend(more); } *lists[i].lock().unwrap() = all; });
        lists.into_iter().flat_map(|l| l.into_inner().unwrap()).collect() }
    /// The foot under each column.
    fn feet_of(&self, puffs: &[Puff]) -> Vec<f32> { let (nx, h, cf) = (self.nx, self.half as f32, self.cell as f32); let mut f = vec![1.0f32; nx * nx]; for q in puffs { let g = |x: f32| ((x + h) / cf - 0.5).round().clamp(0.0, nx as f32 - 1.0) as usize; let (i, j, w) = (g(q.p[0]), g(q.p[1]), (q.r / cf) as usize + 1); if q.p[2] - q.r * q.q > q.base + 0.3 { continue } for b in j.saturating_sub(w)..(j + w + 1).min(nx) { for a in i.saturating_sub(w)..(i + w + 1).min(nx) { let o = b * nx + a; if f[o] == 1.0 || q.base < f[o] { f[o] = q.base } } } } f }
`;
it('are the old files: whoever changes one changes the pictures', () => {
  expect(src('grow').toString()).toContain(NEW);
  const hash = createHash('sha256'); for (const n of ['anvil', 'clouds', 'cyclone', 'fog', 'gcm', 'grow', 'noise', 'relief', 'sunvol']) hash.update(n === 'grow' ? src(n).toString().replace(NEW, '') : src(n));
  expect(hash.digest('hex').slice(0, 12)).toBe('2a957f7c8862');
});
it('the page pass gets the settings that the old program gave it', () => {
  // `wgsl --lon -96 --lat -45 --half 60 --size 64 --hours 49.3` of planet-clouds-4 wrote these.
  const old = [3180814230, 3207857943, 3207922931, 1072693248, 1065261309, 3184923397, 0, 1170675712, 3180814230, 3207857943, 1060439283, 64, 1096076493, 1065110887, 1067869798, 1043163637, 3, 4, 15, 16, 1082759578, 1061614346, 1067869798, 1059134244, 1100460347, 1105723392, 1111831347, 1118066005, 1124916078], rad = Math.PI / 180, lon = -96 * rad, lat = -45 * rad;
  const now = new Uint32Array(pageWords({ c: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], half: 60, size: 64, radiusKm: 6371, hours: 49.3 })), f = (w: number) => new Float32Array(new Uint32Array([w]).buffer)[0]!;
  old.forEach((w, i) => { if (i === 11 || i >= 16 && i < 20) expect(now[i], `word ${i}`).toBe(w); else expect(f(now[i]!), `word ${i}`).toBeCloseTo(f(w), 5); });
});
it('is asked by the version of its file, and gives a sky from a shipped climate', async () => {
  expect(createHash('sha256').update(file).digest('hex').slice(0, 12)).toBe(WEATHER_MAKER);
  const like = [6.2e6, 7.29e-5, 9.6, 101325, 0] as const, end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } }, w = new Weather();
  const state = end(w.climate(land, like, 1, 32, 1)), sent = await packState(state), back = await openState(sent);
  expect(Buffer.from(back.buffer).equals(Buffer.from(state.buffer))).toBe(true); expect(sent.byteLength).toBeLessThan(state.byteLength);
  const history = end(w.history(back, like, 32, 1)), fine = w.sky(history, land, like, 48, undefined, 32, 64)!, at = [{ c: [1, 0, 0], half: 300, size: 128 }, { c: [1, 0, 0], half: 1200, size: 128 }] as const, one = w.sheets(at);
  one.forEach((x, i) => { expect(x.words).toHaveLength(128 * 128 * WORDS); expect(x.spans).toHaveLength(spanCount(128)); expect(at[i]!.half).toBeGreaterThan(0); });
  // The same again from the fine page that was kept.
  const again = new Weather(); expect(again.sky(history, land, like, 48, fine, 32, 64)).toBeNull(); expect(again.sheets(at)).toEqual(one);
}, 120000);
