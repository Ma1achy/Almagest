import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import field from '../../../../../../src/engine/render/volume/air/field.wgsl?raw';

const N = 6, HIGH = 5, CELL_KM = 2, LAYER_KM = 1, HEAD = 4, COLUMN = 32, OPEN = COLUMN + 16 * HIGH, MOMENTS = Math.ceil((OPEN + N * N * HIGH) / 4) * 4;

const CALL = 'airLevelRead(0u, at, within, airLevelClearMom(0u, at))';
export const shader = (text: string, call = CALL) => `
const AIR_H_HAS_LEVEL = 0u;
const AIR_H_OFF_LEVEL = 1u;
struct AirMom { m0: vec4f, m1: vec4f, m2: vec4f, m3: vec4f }
var<private> airLevelRows: array<vec4f, 4>;
@group(0) @binding(0) var<storage, read> words: array<f32>;
@group(0) @binding(1) var<storage, read> asked: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
fn airWord(i: u32) -> f32 { return words[i]; }
fn airU32(i: u32) -> u32 { return u32(words[i]); }
fn airHeadU32(field: u32) -> u32 { return airU32(field); }
fn airLevelHead(field: u32) -> f32 { return words[u32(words[1]) + field]; }
fn airLevelHeadU32(field: u32) -> u32 { return u32(airLevelHead(field)); }
fn airV3(i: u32) -> vec3f { return vec3f(words[i], words[i + 1u], words[i + 2u]); }
fn airV4(i: u32) -> vec4f { return vec4f(words[i], words[i + 1u], words[i + 2u], words[i + 3u]); }
${text}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = asked[id.x];
  for (var i = 0u; i < 4u; i++) { airLevelRows[i] = airV4(u32(words[1]) + 4u * i); }
  let at = vec3f(q.x, q.y, q.z);
  let edge = 0.5;
  let within = edge < q.w;
  let light = ${call};
  told[4u * id.x] = light.m0;
  told[4u * id.x + 1u] = light.m1;
  told[4u * id.x + 2u] = light.m2;
  told[4u * id.x + 3u] = light.m3;
}`;

export function level(open: (o: number) => number, moment: (x: number, y: number, z: number, k: number) => number) {
  const words = new Float32Array(MOMENTS + 16 * N * N * HIGH);
  words.set([1, HEAD], 0);
  const middle = -CELL_KM * N / 2;
  words.set([N, N, HIGH, CELL_KM, LAYER_KM, middle, middle, 1, 1, 0, 0], HEAD);
  words.set([MOMENTS, COLUMN, OPEN], HEAD + 11);
  for (let z = 0; z < HIGH; z++) for (let k = 0; k < 16; k++) words[COLUMN + 16 * z + k] = moment(0, 0, z, k);
  for (let z = 0, o = 0; z < HIGH; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    words[OPEN + o] = open(o);
    for (let k = 0; k < 16; k++) words[MOMENTS + 16 * o + k] = moment(x, y, z, k);
  }
  return words;
}

export function read(text: string, words: Float32Array, asked: Float32Array, call = CALL) {
  const run = new WgslExec(new WgslParser().parse(shader(text, call))), told = new Float32Array(4 * asked.length);
  run.dispatchWorkgroups('main', [asked.length / 4, 1, 1], { 0: { 0: words, 1: asked, 2: told } });
  return told;
}

const places = (within: number) => Float32Array.from([[0.3, -0.7, 2.4], [1.1, 0.2, 1.7], [-0.9, 0.6, 2.9]].flatMap(at => [...at, within]));

it('keeps a light that is the same everywhere, whatever share of the cells is open', () => {
  const words = level(o => o % 3 ? 0.25 + o % 5 / 8 : -1, (_x, _y, _z, k) => k + 1);
  for (const within of [0, 1]) {
    const told = read(field, words, places(within));
    for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) expect(told[16 * i + k]).toBeCloseTo(k + 1, 5);
  }
});

it('rises evenly where the light of its cells does', () => {
  const words = level(() => 1, (x, y, z) => 2 * x + 3 * y + 5 * z);
  for (const within of [0, 1]) {
    const asked = places(within), told = read(field, words, asked);
    for (let i = 0; i < 3; i++) {
      const [x, y, z] = asked.subarray(4 * i, 4 * i + 3), at = (km: number) => km / CELL_KM + N / 2 - 0.5;
      expect(told[16 * i]).toBeCloseTo(2 * at(x!) + 3 * at(y!) + 5 * (z! / LAYER_KM - 0.5), 4);
    }
  }
});
