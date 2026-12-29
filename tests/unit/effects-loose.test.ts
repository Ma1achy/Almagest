/** Loose things on the wind (engine/surface/loose.wgsl), run by the wgsl_reflect interpreter, against the places, speeds, widths and heats of the old program's own code (cloud/planet-effects, blow.rs). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mist from '../../src/engine/body/shaders/mist.wgsl?raw';
import loose from '../../src/engine/surface/loose.wgsl?raw';
import { exact } from './river-wgsl';
import { DROP, EFFECTS, GRAIN, looseOf, looseWords, LOOSE_WORDS, movesSnow, type Loose } from '../../src/makers/ground/effects/index';
import { EFFECT_HEAD, makeEffect } from '../../src/makers/ground/effects/grid';
import { keptOf } from '../../src/makers/ground/kept';

type Row = [number, number, number, number, number, number, number, number, number, number];
const old = JSON.parse(readFileSync(new URL('../fixtures/effects-loose.json', import.meta.url), 'utf8')) as Record<string, { all: number; some: Row[] }>;
const part = (text: string, a: string, b: string) => { const i = text.indexOf(a), j = text.indexOf(b, i); if (i < 0 || j < 0) throw Error(`Not there: ${a}`); return text.slice(i, j); };
// The interpreter loses the first number of a record that is handed on: one is put before it.
const text = part(mist, 'fn stream_mul', '// One drop of a fall') + part(mist, 'fn law_step', '// Snow on the move') + part(mist, 'fn mist_number', 'fn mist_cell') + part(loose, 'struct Kind', 'fn loose_ahead').replace('struct Piece { ', 'struct Piece { first: f32, ').replaceAll('Piece(vec3f(0.0)', 'Piece(0.0, vec3f(0.0)').replaceAll('Piece(p', 'Piece(0.0, p');
const v = Math.sqrt(2 * 9.81 * 13);
const cases: [string, Loose][] = [
  ['grains', { sort: 'adrift', k: GRAIN, wide: 14, tall: 1.6, perM3: 900, seed: 5031, moves: movesSnow(EFFECTS.spindrift!.state) }],
  ['leaves', { sort: 'adrift', k: { size: 0.05, fall: 1.1, flutter: 1, c: [0.3, 0.17, 0.045], tran: [0.22, 0.1, 0.012], gloss: 0.04, flat: true }, wide: 50, tall: 12, perM3: 0.05, seed: 5021 }],
  ['drops', { sort: 'thrown', k: { ...DROP, size: 0.012, fall: 9 }, at: [3, 15, 0.2], v: [0, 0, v * 1.05], spread: 0.07 * v, life: 2 * v / 9.81, n: 26000, seed: 5401, wide: 0.3 }],
  ['sparks', { sort: 'thrown', k: { size: 0.0035, fall: 2.2, c: [0.05, 0.05, 0.05], tran: [0, 0, 0] }, at: [2, 4, 0.1], v: [0, 0, 3], spread: 0.9, life: 1.6, n: 400, seed: 5100, heat: 1330, lift: 1.6, wide: 0.05 }],
];
it.each(cases)('%s fly where the old ones flew', (name, source) => {
  const made = makeEffect('spindrift'), list = looseWords([source]), at = old[name]!.some, words = new Uint32Array(made.words.length + LOOSE_WORDS), f = new Float32Array(words.buffer), ids = Uint32Array.from(at, r => r[0]), out = new Float32Array(12 * at.length);
  words.set(made.words); f.fill(0, EFFECT_HEAD, EFFECT_HEAD + words[0]! ** 2); words[17] = made.words.length; words.set(list.words, made.words.length);
  const code = `${exact(text)}
const LOOSE_WORDS = ${LOOSE_WORDS}u;
@group(0) @binding(0) var<storage, read> store: array<u32>;
@group(0) @binding(1) var<storage, read> ids: array<u32>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = loose_source(0u);
  var one: Piece;
  if (s.sort == 1u) { one = loose_thrown(s, ids[id.x], 6.0); } else { one = loose_adrift(s, ids[id.x], vec3f(0.0, -5.0, 1.13705), 6.0); }
  var there = 0.0; if (one.size > 0.0) { there = 1.0; }
  out[3u * id.x] = vec4f(one.p, there); out[3u * id.x + 1u] = vec4f(one.v, one.size); out[3u * id.x + 2u] = vec4f(one.tone, one.kelvin, 0.0, 0.0);
}`.replaceAll('air.store[', 'store[').replaceAll('air.mist.y', '6.0');
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: words, 1: ids, 2: out } });
  const worst = [0, 0, 0, 0, 0];
  at.forEach((r, i) => { const g = out.subarray(12 * i, 12 * i + 12); expect(g[3], `${r[0]}`).toBe(1);
    for (let k = 0; k < 3; k++) { worst[0] = Math.max(worst[0]!, Math.abs(g[k]! - r[1 + k]!)); worst[1] = Math.max(worst[1]!, Math.abs(g[4 + k]! - r[4 + k]!)); }
    worst[2] = Math.max(worst[2]!, Math.abs(g[7]! / r[7]! - 1)); worst[3] = Math.max(worst[3]!, Math.abs(g[8]! - r[8]!)); worst[4] = Math.max(worst[4]!, Math.abs(g[9]! - r[9]!)); });
  console.log(name, at.length, 'of', old[name]!.all, 'off by at most: place, m; speed, m/s; width, share; tone; K', worst.map(x => x.toPrecision(2)).join(' '));
  // The gusts are kept in bytes: an eighth of a metre a second.
  expect(worst[0]).toBeLessThan(0.15); expect(worst[1]).toBeLessThan(0.3); expect(worst[2]).toBeLessThan(1e-3); expect(worst[3]).toBeLessThan(1e-3); expect(worst[4]).toBeLessThan(3);
}, 200000);
it('throws them only where the state calls for it', () => {
  const kinds = Object.fromEntries(Object.entries(EFFECTS).map(([n, e]) => { const { eye, look } = keptOf(e.on); return [n, looseOf(e, eye, look, () => 0).length]; }));
  expect(kinds).toEqual({ aurora: 0, 'aurora-breakup': 0, 'aurora-corona': 0, 'aurora-orbit': 0, 'aurora-plane': 0, 'aurora-quiet': 0, 'aurora-ribbon': 0, mirage: 0, sparkle: 0, spindrift: 1, halo: 0, pillar: 0, 'wet-tor': 0, 'canyon-dawn': 0, 'canyon-dusk': 0, 'night-cloud': 0, cloudlets: 0, 'river-glint': 0, 'moon-ring': 0, 'canyon-moon': 0, pollen: 2, fireflies: 1, 'wood-mist': 0, geyser: 1, devil: 0, rockfall: 1 }); expect(makeEffect('geyser').loose).toBe(26000); expect(makeEffect('halo').loose).toBe(0);
}, 60000);
