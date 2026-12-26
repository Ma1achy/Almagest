/** Wings of the old station that turn after the sun: at the sun of the old picture just as their maker set them, at another turned about the beam towards it, always inside the ball of their group. */
import { describe, expect, it } from 'vitest';
import { kindCode, layoutsOf, rowValues } from '../../../src/engine/compose';
import { HEAD } from '../../../src/engine/surface/head';
import { onSite } from '../../../src/engine/scene';
import { madeThing } from '../../../src/kinds/made-thing/index';
import { madeItems } from '../../../src/makers/made/things';
import { shapesOf, sunsOf, trianglesOf, turnsOf } from '../../../src/makers/made/core';
import { able, runNative } from './native';

const OLD = 'base station sunup=20 sunaz=60 world=4 turn=2.2 cloud=0.6', LOOSE = `${OLD} loose=1`, BANDS = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]] as [number, number][][], z: 0 };
const count = (line: string) => shapesOf(line).reduce((a, s) => a + s.triangles, 0), unit = (v: readonly number[]) => v.map(x => x / Math.hypot(...v));
const code = () => `${kindCode(madeThing)}
const PIECE_WORDS = ${layoutsOf(madeThing).piece.words}u;
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@group(0) @binding(2) var<storage, read> matter_table: array<vec4u>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let c = made_thing_pose(head_read(0u), head_read(0u).pieces, id.x); out[2u * id.x] = vec4f(c.p, 0.0); out[2u * id.x + 1u] = vec4f(c.n, 0.0); }`;

it('are the same triangles, put by themselves only when asked', () => { expect(count(LOOSE)).toBe(count(OLD)); expect(turnsOf(OLD)).toEqual([]); expect(turnsOf(LOOSE)).toHaveLength(4); }, 60_000);
describe.skipIf(!able)('turning', () => {
  const N = 3000, { row, piece } = layoutsOf(madeThing), first = () => madeItems(LOOSE, onSite(0, [0, 0, 0], 0).place).find(i => i.data.turns)!;
  const posed = (item: ReturnType<typeof first>, to: readonly number[]) => {
    const words = trianglesOf(LOOSE, item.data.run, 0).slice(0, N / 3 * 19), at = { row: HEAD.words, pieces: HEAD.words + row.words }, made = at.pieces + piece.words, pool = new Uint32Array(made + words.length);
    HEAD.write({ at: [0, 0, 0], row: at.row, x: [1, 0, 0], made, y: [0, 1, 0], level: 7, z: [0, 0, 1], item: 1, up: [0, 0, 1], body: 0, shown: 1, sun: to, wind: [0, 0, 0], kelvin: 288, rise_km: 0, soil: [0, 0, 0, 0], sort: 0, pieces: at.pieces, joints: 0, there: 1, pixel: 1, mesh: 0 }, pool, 0, () => 0);
    row.write(rowValues(madeThing, item.data, 0n, BANDS), pool, at.row, () => 0); piece.write(madeThing.piece!.values(item.pieces![0]!), pool, at.pieces, () => 0); pool.set(words, made);
    return { f: new Float32Array(words.buffer), out: runNative(code(), [pool, new Float32Array(8 * N)], N) };
  };
  it('stand at the sun of the picture as they were built', () => {
    const { f, out } = posed(first(), unit(sunsOf(LOOSE)[0]!.at)); let far = 0;
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) far = Math.max(far, Math.abs(out[8 * i + c]! - f[Math.floor(i / 3) * 19 + (i % 3) * 3 + c]!));
    expect(far).toBeLessThan(1e-4);
  }, 60_000);
  it('turn about the beam with the sun, keep their distance from it and stay in their ball', () => {
    const item = first(), a = 1.1, to = [0, Math.cos(a), Math.sin(a)], { axis, at, rest } = item.data.turns!, { f, out } = posed(item, to), g = item.groups![0]!;
    // How far it turned, by hand: the angle from what looked at the sun to where the sun is.
    const w = Math.atan2(rest[1]! * to[2]! - rest[2]! * to[1]!, rest[1]! * to[1]! + rest[2]! * to[2]!), c = Math.cos(w), s = Math.sin(w); expect(axis).toEqual([1, 0, 0]); expect(Math.abs(w)).toBeGreaterThan(0.1);
    let off = 0, out_ = 0;
    for (let i = 0; i < N; i++) {
      const o = Math.floor(i / 3) * 19 + (i % 3) * 3, y = f[o + 1]! - at[1], z = f[o + 2]! - at[2], p = [...out.subarray(8 * i, 8 * i + 3)];
      off = Math.max(off, Math.abs(p[0]! - f[o]!), Math.abs(p[1]! - at[1] - (c * y - s * z)), Math.abs(p[2]! - at[2] - (s * y + c * z))); out_ = Math.max(out_, Math.hypot(...p.map((x, k) => x - g.at[k]!)) - g.reachM);
    }
    expect(off).toBeLessThan(1e-3); expect(out_).toBeLessThanOrEqual(0);
  }, 60_000);
});
