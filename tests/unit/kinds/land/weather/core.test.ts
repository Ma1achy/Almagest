import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { loadWasm } from '../../../helpers/wasm';
import { FINE, pageWords } from '../../../../../src/kinds/land/weather/columns/pages';
import { openState, packState, WEATHER_MAKER, Weather } from '../../../../../src/kinds/land/weather/core';
import { spanCount, WORDS } from '../../../../../src/kinds/land/weather/march/sky';

const wasmUrl = new URL('../../../../../src/kinds/land/weather/weather.wasm', import.meta.url);
interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; begin(world: number, nx: number, days: number, seed: number): void; run(steps: number): number; spin(steps: number): number; wake(world: number, nx: number, days: number): void; sky(world: number, cells: number, w: number, hours: number): void; fine(): void; columns(x: number, y: number, z: number, half: number, size: number, j0: number, j1: number): void }
const land = (() => { const w = 32, o = new Float32Array(w * w / 2 * 6); for (let y = 0; y < w / 2; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 6; o[i] = Math.hypot(x - 10, y - 8) < 4 ? 600 : -3000; o[i + 3] = 1; } return o; })();
function made() {
  const c = loadWasm<Core>(wasmUrl), put = (a: Float32Array) => { const at = c.room(a.length); new Float32Array(c.memory.buffer, at, a.length).set(a); }, out = () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice();
  put(land); c.begin(0, 32, 1, 1); let k = 0; while (c.run(20) < 1) if (++k > 5000) throw new Error('the climate does not end');
  const state = out(), all = new Float32Array(state.length + land.length); all.set(state); all.set(land, state.length); put(all); c.sky(0, 32, 64, 48); c.fine();
  const fine = out(); c.columns(1, 0, 0, 400, 32, 0, 32); return { state, fine, columns: out() };
}
it('the makers of cloud/planet-clouds-4 run from land to columns of cloud, the same each time', () => {
  const a = made(), b = made(), n2 = 32 * 32 / 2;
  expect(a.state).toHaveLength(1 + 7 * n2 + 17 * 6 * 9 * n2); expect(a.fine).toHaveLength(64 * 32 * FINE); expect(a.columns).toHaveLength(32 * 32 * 24);
  for (const x of [a.state, a.fine, a.columns]) expect(x.every(Number.isFinite)).toBe(true);
  expect(Buffer.from(a.columns.buffer).equals(Buffer.from(b.columns.buffer))).toBe(true);
  for (let i = 0; i < 32 * 32; i++) for (const l of [0, 3, 6, 12]) expect(a.columns[24 * i + l + 1]!).toBeGreaterThanOrEqual(a.columns[24 * i + l]!);
});
it('a climate goes on from its shipped state with the same bits', () => {
  const start = () => { const c = loadWasm<Core>(wasmUrl); return { c, put: (a: Float32Array) => { const at = c.room(a.length); new Float32Array(c.memory.buffer, at, a.length).set(a); }, out: () => new Float32Array(c.memory.buffer, c.at(), c.size()).slice() }; };
  const end = (f: (n: number) => number) => { let k = 0; while (f(20) < 1) if (++k > 5000) throw new Error('the climate does not end'); };
  const whole = start(); whole.put(land); whole.c.begin(0, 32, 2, 1); end(n => whole.c.run(n));
  const first = start(); first.put(land); first.c.begin(0, 32, 2, 1); end(n => first.c.spin(n)); const state = first.out();
  const then = start(); then.put(state); then.c.wake(0, 32, 2); end(n => then.c.run(n));
  expect(state).toHaveLength(2 + (4 * 9 + 8) * 32 * 16); expect(Buffer.from(then.out().buffer).equals(Buffer.from(whole.out().buffer))).toBe(true);
});
it('gives the climate, the sky and the cloud columns of the old program to the bit', () => {
  const answers = made(), digest = createHash('sha256');
  for (const words of [answers.state, answers.fine, answers.columns]) digest.update(new Uint8Array(words.buffer));
  // source: 34 builds of the core compared. Climate and sky are the old program's to the bit; 38 of 24,576 words of the columns are of 3c932d5bb, where a high veil thins out before the anvil of a low storm begins. Since cc31118a0c each place of the sky also tells its column's vapour (word 37): the climate, the 37 words before it and all columns here are those of fde81b1a3632cfde to the bit.
  expect(digest.digest('hex').slice(0, 16)).toBe('090ec01b385450a8');
});
it('the page pass gets the settings that the old program gave it', () => {
  const old = [3180814230, 3207857943, 3207922931, 1072693248, 1065261309, 3184923397, 0, 1170675712, 3180814230, 3207857943, 1060439283, 64, 1096076493, 1065110887, 1067869798, 1043163637, 3, 4, 15, 16, 1082759578, 1061614346, 1067869798, 1059134244, 1100460347, 1105723392, 1111831347, 1118066005, 1124916078], rad = Math.PI / 180, lon = -96 * rad, lat = -45 * rad;
  const now = new Uint32Array(pageWords({ c: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], half: 60, size: 64, radiusKm: 6371, hours: 49.3 })), f = (w: number) => new Float32Array(new Uint32Array([w]).buffer)[0]!;
  old.forEach((w, i) => { if (i === 11 || i >= 16 && i < 20) expect(now[i], `word ${i}`).toBe(w); else expect(f(now[i]!), `word ${i}`).toBeCloseTo(f(w), 5); });
});
it('is asked by the version of its file, and gives a sky from a shipped climate', async () => {
  expect(createHash('sha256').update(readFileSync(wasmUrl)).digest('hex').slice(0, 12)).toBe(WEATHER_MAKER);
  const like = [6.2e6, 7.29e-5, 9.6, 101325, 0] as const, end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } }, w = new Weather();
  const state = end(w.climate(land, like, 1, 32, 1)), sent = await packState(state), back = await openState(sent);
  expect(Buffer.from(back.buffer).equals(Buffer.from(state.buffer))).toBe(true); expect(sent.byteLength).toBeLessThan(state.byteLength);
  const history = end(w.history(back, like, 32, 1)), fine = w.sky(history, land, like, 48, undefined, 32, 64)!, at = [{ c: [1, 0, 0], half: 300, size: 128 }, { c: [1, 0, 0], half: 1200, size: 128 }] as const, one = w.sheets(at);
  one.forEach((x, i) => { expect(x.words).toHaveLength(128 * 128 * WORDS); expect(x.spans).toHaveLength(spanCount(128)); expect(at[i]!.half).toBeGreaterThan(0); });
  const again = new Weather(); expect(again.sky(history, land, like, 48, fine, 32, 64)).toBeNull(); expect(again.sheets(at)).toEqual(one);
});
