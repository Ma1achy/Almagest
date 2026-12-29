import { beforeAll, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { mapCodes } from '../../src/weather/columns/maps';
import { WORD_BYTES, wordWords } from '../../src/weather/columns/word';
import { pageWords } from '../../src/weather/columns/pass';
import { Weather, type Word } from '../../src/weather/core';
import { frameAt, type V3 } from '../../src/weather/march/sky';

// What the land says to the clouds: the shader's text beside the core's. The core's `columns` give the seated column; its weather before a column is asked through `inputs`-like windows, so here the law is held at single places.
const R = 6371, unit = (v: readonly number[]) => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; }, N = 640, CELL = 1200;
/** Two ridges and a plain, m. */
const heights = Float32Array.from({ length: N * N }, (_, o) => { const x = (o % N + 0.5 - N / 2) * CELL / 1e3, y = (Math.floor(o / N) + 0.5 - N / 2) * CELL / 1e3; return Math.max(2600 * Math.exp(-(((x - 60) / 14) ** 2)) + 900 * Math.exp(-(((x + 40) ** 2 + (y - 30) ** 2) / 500)) - 60, -200); });
const c = unit([0.0652, 0.8465, 0.5283]), say: Word = { c, gain: 1, breeze: [10.4, 9.4], shear: [18.8, 6.8], squall: [-11, -47, 132, 70, 11, 220], cells: N, cellM: CELL, heights };
let maker: Weather, hills: Float32Array<ArrayBuffer>, land: Float32Array;
beforeAll(() => {
  const like = [6.371e6, 7.29e-5, 9.81, 101325, 0] as const, w = 32, end = <T>(g: Generator<number, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } }; land = new Float32Array(w * w / 2 * 6).map((_, i) => i % 6 === 0 ? -3000 : 0);
  maker = new Weather(); const history = end(new Weather().history(end(new Weather().climate(land, like, 1, 32, 1)), like, 32, 1)); maker.sky(history, land, like, 33, undefined, 32, 64);
}, 120000);
it('the settings are as long as the shader reads them', () => { expect(wordWords(say).byteLength).toBe(WORD_BYTES); });
it('a world whose land says nothing has the page passes it had', () => { for (const t of Object.values(mapCodes())) expect(t).not.toMatch(/word_/); expect(mapCodes(true)['cloud-window']).toContain('word_lift(d);'); expect(mapCodes(true)['cloud-finish']).toBe(mapCodes()['cloud-finish']); });
it('the shader lifts and seats as the core does', () => {
  const half = 90, size = 48, page = { c, half, size, radiusKm: R, hours: 33 }, before = maker.inputs(page); hills = maker.word(say); expect(hills).toHaveLength(N * N); expect(Math.max(...hills)).toBeGreaterThan(2); expect(Math.max(...hills)).toBeLessThan(2.6);
  const want = maker.inputs(page), columns = maker.columns(page); maker.word(null); expect(Buffer.from(maker.inputs(page).buffer).equals(Buffer.from(before.buffer)), 'the word is taken back').toBe(true);
  const both = mapCodes(true), cutOut = (t: string, from: string) => { const i = t.indexOf(from), j = t.indexOf('\n}', i); return t.slice(i, t[t.indexOf('\n', i) - 1] === '}' ? t.indexOf('\n', i) : j + 2); };
  const names = ['fn at_(', 'fn hash(', 'fn g3(', 'fn noise(', 'fn word_xy(', 'fn word_sm(', 'fn word_bs(', 'fn word_at(', 'fn word_pushed(', 'fn word_lift('], w = both['cloud-window'], head = w.slice(w.indexOf('struct Page'), w.indexOf('struct Window')), s = w.indexOf('struct Word'), wordHead = w.slice(s, w.indexOf('fn word_xy('));
  const exec = new WgslExec(new WgslParser().parse(`${head}const PI = 3.14159265;\n@group(0) @binding(0) var<storage, read> P: Page;\n@group(0) @binding(1) var<storage, read_write> asked: array<f32>;\n${wordHead.replace('var<uniform> word', 'var<storage, read> word')}\nvar<private> f: array<f32, 37>;\n${names.map(n => cutOut(w, n)).join('\n')}\n${cutOut(both['cloud-columns'], 'fn word_seat(')}
@compute @workgroup_size(1) fn main() { let d = at_(asked[0], asked[1]); for (var k = 0u; k < 37u; k++) { f[k] = asked[2u + k]; } word_lift(d); for (var k = 0u; k < 37u; k++) { asked[2u + k] = f[k]; } var c: array<f32, 24>; for (var k = 0u; k < 24u; k++) { c[k] = asked[39u + k]; } let o = word_seat(d, c); for (var k = 0u; k < 24u; k++) { asked[39u + k] = o[k]; } }`));
  let worst = 0, line = 0, ridge = 0, seatOff = 0; const P = new Uint8Array(pageWords(page)), words = wordWords(say);
  for (let i = 0; i < size * size; i += 7) {
    const x = i % size, y = Math.floor(i / size), io = new Float32Array(63); io.set([x, y]); io.set(before.subarray(41 * i, 41 * i + 37), 2); exec.dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: P, 1: io, 8: words, 9: hills } });
    for (let k = 0; k < 37; k++) { const a = io[2 + k]!, b = want[41 * i + k]!; worst = Math.max(worst, Math.abs(a - b) / ([8, 10, 11, 12, 16].includes(k) ? Math.max(1, Math.abs(b)) : 1)); }
    if (want[41 * i + 8]! - before[41 * i + 8]! > 20) line++; if (want[41 * i + 4]! / before[41 * i + 4]! > 1.1) ridge++;
    // Seated: a column with no height is moved by the ground alone, and the wind at the ice by the shear.
    const h = io[39]!, up = columns[24 * i]!; if (h > 0.05) seatOff = Math.max(seatOff, Math.max(h - up - 0.01, 0));
  }
  if (process.env.SHOW) console.log('WORD worst', worst, 'on the line', line, 'on the ridge', ridge, 'seat', seatOff); expect(line).toBeGreaterThan(20); expect(ridge).toBeGreaterThan(10); expect(worst).toBeLessThan(4e-3); expect(seatOff).toBeLessThan(0.01);
}, 300000);
it('a squall stands where the record has it, and brings rain', () => {
  maker.word({ ...say, heights: undefined, cells: 0 }); const [e, n] = frameAt(c), at = (x: number, y: number) => { const d = unit(c.map((v, k) => v + (e[k]! * x + n[k]! * y) / R)), q = maker.inputs({ c: d, half: 0.5, size: 2 }); return q[8]!; };
  expect(at(-11, -47)).toBeGreaterThan(at(60, 60) + 100); const a = 132 * Math.PI / 180; expect(at(-11 + 40 * Math.sin(a), -47 + 40 * Math.cos(a)), 'along it').toBeGreaterThan(60); expect(at(-11 + 45 * Math.cos(a), -47 - 45 * Math.sin(a)), 'across it').toBeLessThan(40); maker.word(null);
}, 60000);
