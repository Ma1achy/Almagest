/** Runs a kind's K_pose in the wgsl_reflect interpreter, for one level of one item, for six pieces, and some 1500 corners of each. */
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { kindCode, layoutsOf, rowValues } from '../../../src/engine/compose';
import { jobKey } from '../../../src/engine/jobs';
import { wgslName, type AnyKind, type Item, type Made } from '../../../src/engine/kind';
import { HEAD } from '../../../src/engine/surface/head';
import type { V3 } from '../../../src/core/matter-types';

/** The interpreter shifts as JavaScript does: a u32 with its top bit set comes out below zero, where WGSL fills in noughts. Each shift to the right by a fixed number is cut to the bits that are left. */
const shiftsOf = (code: string) => code.replace(/([A-Za-z_][\w.]*(?:\[[^\][]*\])?) >> (\d+)u/g, (_, x: string, n: string) => `((${x} >> ${n}u) & ${2 ** (32 - Number(n)) - 1}u)`);
export interface Corner { p: V3; n: V3; uv: [number, number]; part: number; edge: number; own: number }
const code = new Map<AnyKind, WgslExec>();

/** What a job makes of a record is always the same (free.test.ts): the last few are kept, for some take seconds. */
const done = new Map<string, Made>();
function worked(k: AnyKind, job: string, data: unknown): Made {
  const j = k.jobs![job]!, of = j.of?.(data) ?? data, key = jobKey(k, job, of), made = done.get(key) ?? j.run(of);
  done.delete(key); done.set(key, made); if (done.size > 12) done.delete(done.keys().next().value!);
  return made;
}

export function posed(k: AnyKind, item: Item<any, any>, level: number, mostPieces = 6, mostCorners = 1500, mesh = 0, t = 0n, from: V3 = [0, 0, 0]): Corner[][] {
  const { row, piece } = layoutsOf(k), L = mesh ? k.levels[level]!.more![mesh - 1]! : k.levels[level]!, job = L.needs?.job, made = job ? worked(k, job, item.data) : null, material = () => 0;
  const pieces = (item.pieces ?? [undefined]).slice(0, mostPieces), at = { row: HEAD.words, pieces: HEAD.words + row.words, made: 0 }, stride = piece.words;
  at.made = at.pieces + pieces.length * stride;
  const joints = k.joints?.count(item.data) ?? 0, jointsAt = joints ? at.made + (made?.words.length ?? 0) : 0;
  const pool = new Uint32Array(at.made + (made?.words.length ?? 0) + 8 * joints + 1);
  if (joints) k.joints!.at(item.data, t, new Float32Array(pool.buffer, 4 * jointsAt, 8 * joints));
  HEAD.write({ at: from, row: at.row, x: [1, 0, 0], made: at.made, y: [0, 1, 0], level, z: [0, 0, 1], item: 1, up: [0, 0, 1], body: 0, shown: 1, pixel: 1 / 1600, sun: [0, 0, 1], wind: [0, 0, 0], kelvin: 288, rise_km: 0, soil: [0, 0, 0, 0], sort: 0, pieces: at.pieces, joints: jointsAt, there: 1, mesh }, pool, 0, material);
  row.write(rowValues(k, item.data, t, { channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 }), pool, at.row, material);
  pieces.forEach((p, i) => { if (p !== undefined) piece.write(k.piece!.values(p), pool, at.pieces + i * stride, material); });
  if (made) pool.set(made.words, at.made);
  const every = made?.index.length ? Uint32Array.from(new Set(made.index)) : Uint32Array.from({ length: made?.corners ?? L.corners! }, (_, i) => i), step = Math.ceil(every.length / mostCorners), corners = every.filter((_, i) => i % step === 0), out = new Float32Array(pieces.length * corners.length * 12);
  let exec = code.get(k);
  if (!exec) code.set(k, exec = new WgslExec(new WgslParser().parse(`${shiftsOf(kindCode(k).replaceAll('0xffffffffu', '0xffff00u'))}
const PIECE_WORDS = ${layoutsOf(k).piece.words}u;
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(2) var<storage, read> asked: array<u32>;
@group(0) @binding(3) var<storage, read_write> out: array<f32>;
@group(0) @binding(4) var<storage, read> how: array<u32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = ${wgslName(k.id)}_pose(head_read(0u), how[0] + how[1] * id.y, asked[id.x]);
  let o = 12u * (id.y * how[2] + id.x);
  out[o] = c.p.x; out[o + 1u] = c.p.y; out[o + 2u] = c.p.z; out[o + 3u] = c.n.x; out[o + 4u] = c.n.y; out[o + 5u] = c.n.z;
  out[o + 6u] = c.uv.x; out[o + 7u] = c.uv.y; out[o + 8u] = f32(c.part); out[o + 9u] = c.edge; out[o + 10u] = c.own;
}`)));
  exec.dispatchWorkgroups('main', [corners.length, pieces.length, 1], { 0: { 0: pool, 1: new Uint32Array(16), 2: corners, 3: out, 4: new Uint32Array([at.pieces, stride, corners.length, 0]) } });
  return pieces.map((_, i) => Array.from(corners, (_c, j) => { const f = out.subarray(12 * (i * corners.length + j)); return { p: [f[0]!, f[1]!, f[2]!], n: [f[3]!, f[4]!, f[5]!], uv: [f[6]!, f[7]!], part: f[8]!, edge: f[9]!, own: f[10]! }; }));
}
