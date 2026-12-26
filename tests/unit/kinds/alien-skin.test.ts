import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { expect, it } from 'vitest';
import { OLD_MAT, packOld } from '../../../src/makers/craft/laid/dress';
import { kindCode, layoutsOf } from '../../../src/engine/compose';
import { MatterTable } from '../../../src/engine/matter/table';
import { packNormal } from '../../../src/engine/surface/ball';
import { HEAD } from '../../../src/engine/surface/head';
import { CORNER, HEAD as WORDS } from '../../../src/makers/fauna/plans/words';
import { alienAnimal } from '../../../src/kinds/alien-animal/index';
import old from './alien-skins.old.json';

type Corner = [...number[], [number, number], number[], number[]];
/** Points on skins, webs, eyes and scales, and what living-draw's own `dress` said of each (cloud/aliens-2, beast.rs and cover.rs, run by the old program). */
interface Probe { kind: number; mat: number[]; c: Corner[]; u: number; v: number; d: number[]; fp: number; n: number[]; refl: number[]; tran: number[]; rough: number; f0: number; soft: number[][] }
it('sees skins, webs and eyes as the old tracer did', () => {
  // The interpreter multiplies in doubles and shifts signs in: 32 bits need two halves and a mask there.
  const code = kindCode(alienAnimal).replaceAll('0xffffffffu', '0xffff00u').replace(/(bitcast<u32>\([^()]*\)|\(h \^ \(h >> \d+u\)\)|\bh) \* (0x[0-9a-fA-F]{8}u)/g, 'mul32($1, $2)').replace(/\bh >> (\d+)u/g, (_, n: string) => `((h >> ${n}u) & ${2 ** (32 - +n) - 1}u)`);
  const exec = new WgslExec(new WgslParser().parse(`${code}
fn mul32(a: u32, b: u32) -> u32 { let lo = (a & 0xffffu) * (b & 0xffffu); let mid = ((a >> 16u) & 0xffffu) * (b & 0xffffu) + (a & 0xffffu) * ((b >> 16u) & 0xffffu); return (lo + (mid & 0xffffu) * 65536u) ^ 0u; }
const PIECE_WORDS = ${layoutsOf(alienAnimal).piece.words}u;
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(2) var<storage, read> ask: array<f32>;
@group(0) @binding(3) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main() {
  let it = head_read(0u);
  let m = being_matter(it, Hit(vec3f(ask[0], ask[1], ask[2]), vec3f(ask[3], ask[4], ask[5]), vec2f(ask[6], ask[7]), 0u, 0.0, 0.0), ask[8], 0.0);
  let let_by = maker_through;
  let all = array<f32, 17>(m.n.x, m.n.y, m.n.z, m.share.x * m.shade, m.share.y * m.shade, m.share.z * m.shade, let_by.x, let_by.y, let_by.z, m.rough, tissue.front, tissue.soft.x, tissue.soft.y, tissue.soft.z, tissue.plain.x, tissue.plain.y, tissue.plain.z);
  for (var i = 0u; i < 17u; i++) { out[i] = all[i]; }
}`));
  // In bands at the makers' own three wavelengths their colours come through as they are.
  const table = new MatterTable().words({ channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]], z: 0 });
  const worst: Record<string, number> = {}, note = (k: string, x: number) => { worst[k] = Math.max(worst[k] ?? 0, x); };
  for (const s of old as unknown as Probe[]) {
    const pool = new Uint32Array(HEAD.words + WORDS + 3 * CORNER + 3 + OLD_MAT), f = new Float32Array(pool.buffer), first = HEAD.words, w = [1 - s.u - s.v, s.u, s.v], p = [0, 1, 2].map(k => s.c.reduce((a, c, i) => a + w[i]! * (c[k] as number), 0)), n = [3, 4, 5].map(k => s.c.reduce((a, c, i) => a + w[i]! * (c[k] as number), 0)), at = p.map((x, k) => x - s.d[k]!);
    HEAD.write({ at: at.map(x => -x), row: 0, x: [1, 0, 0], made: first, y: [0, 1, 0], level: 3, z: [0, 0, 1], item: 1, up: [0, 0, 1], body: 0, shown: 1, sun: [0, 0, 1], wind: [0, 0, 0], kelvin: 288, rise_km: 0, soil: [0, 0, 0, 0], sort: 0, pieces: 0, joints: 0, there: 1, mesh: 0, pixel: 1e-3 }, pool, 0, () => 0);
    pool.set([0, 1, WORDS, WORDS + 3 * CORNER, WORDS + 3 * CORNER + 3, 0, 1, 1], first);
    s.c.forEach((c, i) => {
      const o = first + WORDS + CORNER * i, uv = c[9] as [number, number], aux = c[10] as number[], col = c[11] as number[];
      f.set(c.slice(0, 3) as number[], o); pool[o + 3] = packNormal(c.slice(3, 6) as [number, number, number]); pool[o + 5] = 65535; f.set(c.slice(6, 9) as number[], o + 7); for (let k = 0; k < 4; k++) pool[o + 10 + k] = (aux[4 * k]! | aux[4 * k + 1]! << 8 | aux[4 * k + 2]! << 16 | aux[4 * k + 3]! << 24) >>> 0;
      f.set(uv, o + 14); pool[o + 16] = (col[0]! | col[1]! << 8 | col[2]! << 16 | col[3]! << 24) >>> 0;
    });
    pool.set([0, 1, 2], first + WORDS + 3 * CORNER); const x = s.mat; f.set(packOld({ kind: s.kind, refl: [x[0]!, x[1]!, x[2]!], tran: [x[3]!, x[4]!, x[5]!], rough: x[6]!, f0: x[7]!, vein: x[8]!, nv: x[9]!, bump: x[10]!, moss: x[11]!, spot: x[12]!, lichen: x[13]! }), first + WORDS + 3 * CORNER + 3);
    const out = new Float32Array(17); exec.dispatchWorkgroups('main', 1, { 0: { 0: pool, 1: table, 2: new Float32Array([...p, ...n, s.u, s.v, s.fp]), 3: out } });
    const o = [...out], tag = `kind ${s.kind}`;
    note(`${tag} slope`, 1 - o.slice(0, 3).reduce((a, x, k) => a + x * s.n[k]!, 0)); note(`${tag} colour`, Math.max(...s.refl.map((x, k) => Math.abs(x - o[3 + k]!)))); note(`${tag} rough`, Math.abs(Math.max(s.rough ** 2, 0.02) - o[9]!)); note(`${tag} mirrored`, Math.abs(s.f0 - o[10]!));
    if (s.kind !== 10) { note(`${tag} through`, Math.max(...s.tran.map((x, k) => Math.abs(x - o[6 + k]!)))); s.soft.forEach((q, c) => { const m = [0, 1, 2].map(k => o[k]! * (1 - o[11 + c]!) + o[14 + k]! * o[11 + c]!), l = Math.hypot(...m); note(`${tag} soft`, 1 - m.reduce((a, x, k) => a + x / l * q[k]!, 0)); }); }
  }
  expect(Object.entries(worst).filter(([, x]) => !(x < 0.004)), JSON.stringify(worst)).toEqual([]);
}, 300_000);
