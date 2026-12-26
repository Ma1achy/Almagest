/** The skin of made things in the shader beside the makers' own (src/makers/made/core, `skin`): at the same places on the same triangles the same colour, side, dullness. The shader runs on the processor (native.ts). */
import { describe, expect, it } from 'vitest';
import { kindCode, layoutsOf, rowValues } from '../../../src/engine/compose';
import { HEAD } from '../../../src/engine/surface/head';
import { madeThing } from '../../../src/kinds/made-thing/index';
import { skinOf, trianglesOf, TRIANGLE } from '../../../src/makers/made/core';
import { madeItems } from '../../../src/makers/made/things';
import { onSite } from '../../../src/engine/scene';
import { randF32 } from '../../../src/core/rng';
import { able, runNative } from './native';

/** The makers' own three wavelengths. */
const BANDS = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]] as [number, number][][], z: 0 };
const code = () => `${kindCode(madeThing)}
const PIECE_WORDS = ${layoutsOf(madeThing).piece.words}u;
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(2) var<storage, read> asked: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = asked[2u * id.x]; let b = asked[2u * id.x + 1u];
  var it = head_read(0u); it.level = 7u; it.at = -b.xyz;
  let m = made_thing_matter(it, Hit(a.xyz, vec3f(0.0, 0.0, 1.0), vec2f(f32(u32(b.w) & 4095u), f32(u32(b.w) >> 12u)) - 2048.0, 0u, 0.0, 0.0), a.w);
  out[4u * id.x] = maker_told; out[4u * id.x + 1u] = vec4f(maker_front, m.rough); out[4u * id.x + 2u] = vec4f(m.n, m.kelvin); out[4u * id.x + 3u] = vec4f(maker_way, m.lamp.y);
}`;

const unfolded = (w: number) => { const x = Math.max(-1, (w << 16 >> 16) / 32767), y = Math.max(-1, (w >> 16) / 32767), z = 1 - Math.abs(x) - Math.abs(y), s = (v: number) => v >= 0 ? 1 : -1, a = z < 0 ? [(1 - Math.abs(y)) * s(x), (1 - Math.abs(x)) * s(y), z] : [x, y, z], l = Math.hypot(...a); return a.map(q => q / l); };
export function compared(line: string, points: number, foots: readonly number[], shapes = 3) {
  const items = madeItems(line, onSite(0, [0, 0, 0], 0).place), offs: { pattern: number; sent: number; side: number; rough: number; way: number }[] = [];
  const by = new Map<number, (typeof items)[number]>(); for (const i of items) if (!by.has(i.data.run.shape)) by.set(i.data.run.shape, i);
  for (const item of [...by.values()].slice(0, shapes)) {
    // The first of its triangles, each in the makers' list with panes.
    const { run, stuffs } = item.data, one = { ...item, pieces: item.pieces!.slice(0, 1) }, words = trianglesOf(line, run, 0), f = new Float32Array(words.buffer), n = words.length / TRIANGLE;
    const { row, piece } = layoutsOf(madeThing), at = { row: HEAD.words, pieces: HEAD.words + row.words }, meshAt = at.pieces + piece.words, pool = new Uint32Array(meshAt + words.length), s = one.pieces[0]!;
    HEAD.write({ at: [0, 0, 0], row: at.row, x: [1, 0, 0], made: 0, y: [0, 1, 0], level: 7, z: [0, 0, 1], item: 1, up: [0, 0, 1], body: 0, shown: 1, sun: [0, 0, 1], wind: [0, 0, 0], kelvin: 288, rise_km: 0, soil: [0, 0, 0, 0], sort: 0, pieces: at.pieces, joints: 0, there: 1, pixel: 1, mesh: 0 }, pool, 0, () => 0);
    row.write(rowValues(madeThing, { ...item.data, dirtM: 0 }, 0n, BANDS), pool, at.row, () => 0); piece.write(madeThing.piece!.values(s), pool, at.pieces, () => 0); pool.set(words, meshAt);
    const ask = new Float32Array(points * 8), old = [];
    for (let i = 0; i < points; i++) {
      const k = Math.floor(randF32(run.shape, i, 0, 0) * n), o = k * TRIANGLE, a = 0.05 + 0.85 * randF32(run.shape, i, 1, 0), u = a * randF32(run.shape, i, 2, 0), w = a - u, p = [0, 1, 2].map(c => f[o + c]! * (1 - u - w) + f[o + 3 + c]! * u + f[o + 6 + c]! * w) as [number, number, number];
      const e1 = [0, 1, 2].map(c => f[o + 3 + c]! - f[o + c]!), e2 = [0, 1, 2].map(c => f[o + 6 + c]! - f[o + c]!), g = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!], l = Math.hypot(...g), foot = foots[i % foots.length]!;
      const put = (v: readonly number[]) => [0, 1, 2].map(c => s.axes[0][c]! * v[0]! + s.axes[1][c]! * v[1]! + s.axes[2][c]! * v[2]!), here = put(p).map((x, c) => x + s.at[c]!), size = Math.hypot(...s.axes[0]), way = put(g).map(x => x / l / size);
      ask.set([...here, foot, ...here.map((x, c) => x + 30 * way[c]!), meshAt + o], 8 * i); old.push({ k, u, w, foot, l, size, g0: g });
    }
    const out = runNative(code(), [pool, new Uint32Array(4096), ask, new Float32Array(points * 16)], points);
    old.forEach(({ k, u, w, foot, l, size, g0 }, i) => {
      const o0 = k * TRIANGLE;
      if (Math.abs(size - 1) > 1e-9 || l < 1e-9) return;   // the makers' skin is asked on the shape itself
      const m = skinOf(line, run, k, u, w, foot, s.seed), r = out.subarray(16 * i), pattern = stuffs[words[k * TRIANGLE + 18]!]!.pattern, turn = (v: readonly number[]) => [0, 1, 2].map(c => s.axes[0][c]! * v[0]! + s.axes[1][c]! * v[1]! + s.axes[2][c]! * v[2]!), n0 = turn(m.n);
      const far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...[0, 1, 2].map(c => Math.abs(a[c]! - b[c]!)));
      // A face thinner than the pixel has its gloss spread after the skin: such dullness is not compared.
      const e = (c: number) => unfolded(words[o0 + 9 + c]!), smooth = [0, 1, 2].map(c => e(0)[c]! * (1 - u - w) + e(1)[c]! * u + e(2)[c]! * w), grazing = Math.abs(smooth.reduce((a, x, c) => a + x * g0[c]!, 0)) / l / Math.hypot(...smooth) < 0.05;
      // Seen along its smooth side the tracer took the face's own instead: straight above such a corner the two differ by that.
      offs.push({ pattern, sent: far(r, m.sent), side: grazing ? 0 : far(r.subarray(8, 11), n0), rough: Math.max(0, m.rough - r[7]!), way: far(r.subarray(12, 15), [m.metal, m.through, m.dust]) });
    });
  }
  return offs;
}
export const worst = (list: ReturnType<typeof compared>, share: number) => Object.fromEntries((['sent', 'side', 'rough', 'way'] as const).map(k => [k, list.map(x => x[k]).sort((a, b) => a - b)[Math.floor((list.length - 1) * share)]!]));

describe.skipIf(!able)('the skin of made things', () => {
  it.each(['craft over id=winged-carrier pitch=88', 'craft over id=grown-shell', 'base station sunup=20'])('%s', line => {
    const list = compared(line, 3000, [0.0005, 0.003, 0.02, 0.15]);
    expect(list.length).toBeGreaterThan(100);
    const w = worst(list, 0.97);
    // Single against double precision: a cell's edge may fall on the other side, seldom.
    expect(w.sent).toBeLessThan(0.004); expect(w.side).toBeLessThan(0.01); expect(w.rough).toBeLessThan(0.01); expect(w.way).toBeLessThan(1e-6);
  }, 300_000);
});
it.runIf(process.env.MADE_SAY)('says', () => { for (const line of process.env.MADE_SAY!.split('|')) { const list = compared(line, 4000, [0.0005, 0.003, 0.02, 0.15], 99); for (const p of new Set(list.map(x => x.pattern))) { const l = list.filter(x => x.pattern === p); console.log('LOG', p, l.length, JSON.stringify(worst(l, 0.5)), JSON.stringify(worst(l, 0.97))); } } }, 600_000);
