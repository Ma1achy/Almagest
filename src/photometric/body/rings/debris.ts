/** Debris on free orbits, days after a breakup or a meeting of two rings: a map by radius and angle about the planet's axis, made once by the old maker (tools/planetary/ring-debris.rs, from ringrecord.py `debris_scene` of cloud/rings-ice-2), for body/ring-debris.wgsl. Lengths in planet radii. */
import { unwaved, waves } from '../giants/wave';
import type { Sums } from './table';
import { reflects } from './tilted';

export type DebrisName = 'young' | 'cross';
/** Steps of radius by steps of angle; numbers of a place in the maker's file: depth of stones, of dust, sum of heights, of their squares, glow of fresh impacts. */
export const DEBRIS_ROOM = [512, 1120] as const, MADE = 5;
export interface Debris { r0: number; r1: number; /** Greatest glow. */ most: number; /** For each place, radius after radius: depth of stones, of dust, height of its middle, and its spread in ten thousandths with the share of the greatest glow behind the point. */ texels: Float32Array<ArrayBuffer> }
const HEAD = 7, STEPS = [2.5, 2.5, 4, 4, 4] as const, [NR, NA] = DEBRIS_ROOM, N = NR * NA;
const piped = async (d: Uint8Array<ArrayBuffer>, by: GenericTransformStream) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(by)).arrayBuffer());
/** Depths go by their cube roots, which the eye tells evenly; heights hold where there is nothing, so that no edge is written. */
export async function packDebris(made: Float32Array, r0: number, r1: number): Promise<Uint8Array<ArrayBuffer>> {
  const most = [0, 0, 0], z = new Float32Array(N), s = new Float32Array(N); let tall = 0, wide = 0;
  for (let i = 0; i < N; i++) { const a = made[5 * i]!, b = made[5 * i + 1]!, d = a + b; most[0] = Math.max(most[0]!, a); most[1] = Math.max(most[1]!, b); most[2] = Math.max(most[2]!, made[5 * i + 4]!); if (d < 1e-5) { z[i] = NaN; continue; } z[i] = made[5 * i + 2]! / d; s[i] = Math.sqrt(Math.max(made[5 * i + 3]! / d - z[i]! ** 2, 0)); tall = Math.max(tall, Math.abs(z[i]!)); wide = Math.max(wide, s[i]!); }
  // Where nothing is, the last height inward or outward goes on.
  for (let j = 0; j < NA; j++) for (const way of [1, -1]) { let hz = NaN, hs = 0; for (let k = 0; k < NR; k++) { const i = j * NR + (way > 0 ? k : NR - 1 - k); if (Number.isNaN(z[i]!)) { if (!Number.isNaN(hz)) { z[i] = hz; s[i] = hs; } } else { hz = z[i]!; hs = s[i]!; } } }
  const root = (c: number, k: number) => Float32Array.from({ length: N }, (_, i) => 255 * Math.cbrt(made[5 * i + c]! / Math.max(most[k]!, 1e-9)));
  const planes = [root(0, 0), root(1, 1), z.map(x => 127.5 + 127.5 * (x || 0) / tall), s.map(x => 255 * Math.sqrt(x / wide)), root(4, 2)].map((p, c) => waves(p, NR, NA, STEPS[c]!)), all = new Uint8Array(planes.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of planes) { all.set(p, o); o += p.length; }
  const body = await piped(all, new CompressionStream('deflate-raw')), out = new Uint8Array(4 * HEAD + body.length); out.set(new Uint8Array(new Float32Array([r0, r1, tall, wide, ...most]).buffer)); out.set(body, 4 * HEAD); return out;
}
export async function readDebris(file: ArrayBuffer): Promise<Debris> {
  const [r0, r1, tall, wide, a, b, c] = new Float32Array(file.slice(0, 4 * HEAD)) as unknown as [number, number, number, number, number, number, number], d = await piped(new Uint8Array(file, 4 * HEAD), new DecompressionStream('deflate-raw')); let o = 0;
  const [stones, dust, z, s, hot] = STEPS.map(step => { const { plane, used } = unwaved(d, o, NR, NA, step); o += used; return plane; }) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array], share = (x: number) => Math.min(Math.max(x / 255, 0), 1); if (o !== d.length) throw new Error('A cloud of debris is not whole');
  const texels = new Float32Array(4 * N); for (let i = 0; i < N; i++) texels.set([a * share(stones[i]! - 1) ** 3, b * share(dust[i]! - 1) ** 3, tall * (2 * share(z[i]!) - 1), Math.round(1000 * wide * share(s[i]!) ** 2 * 10) + .99 * share(hot[i]! - 1) ** 3], 4 * i);
  return { r0, r1, most: c, texels };
}
/** Debris all made on one line in the equator, where two rings go through one another: a map about that line and not about the axis, for its pieces fly every way. Places along it, distances from it in even ratios, angles round it (tools/planetary/ring-debris.rs, LINE). */
export const LINE_ROOM = [90, 56, 112] as const, LINE_MADE = 3;
const M = LINE_ROOM[0] * LINE_ROOM[1] * LINE_ROOM[2], FAINT = 1e-6;
export interface LineDebris { /** Way of the line, radians from where longitudes count. */ line: number; texels: Float32Array<ArrayBuffer> }
/** Depths by volume go by their logs: the thread on the line is a million times as thick as the fog. */
export async function packLine(made: Float32Array, line: number): Promise<Uint8Array<ArrayBuffer>> {
  const w = LINE_ROOM[0] * LINE_ROOM[1], h = LINE_ROOM[2], most = [0, 1, 2].map(c => { let m = 0; for (let i = 0; i < M; i++) m = Math.max(m, made[3 * i + c]!); return Math.max(m, 1e-12); }), whole = Math.log1p(1 / FAINT);
  const planes = most.map((m, c) => waves(Float32Array.from({ length: M }, (_, i) => 255 * Math.log1p(made[3 * i + c]! / m / FAINT) / whole), w, h, 1.5)), all = new Uint8Array(planes.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of planes) { all.set(p, o); o += p.length; }
  const body = await piped(all, new CompressionStream('deflate-raw')), out = new Uint8Array(16 + body.length); out.set(new Uint8Array(new Float32Array([line, ...most]).buffer)); out.set(body, 16); return out;
}
export async function readLine(file: ArrayBuffer): Promise<LineDebris> {
  const [line, ...most] = new Float32Array(file.slice(0, 16)) as unknown as [number, number, number, number], d = await piped(new Uint8Array(file, 16), new DecompressionStream('deflate-raw')), whole = Math.log1p(1 / FAINT), texels = new Float32Array(4 * M); let o = 0;
  most.forEach((m, c) => { const { plane, used } = unwaved(d, o, LINE_ROOM[0] * LINE_ROOM[1], LINE_ROOM[2], 1.5); o += used; for (let i = 0; i < M; i++) texels[4 * i + c] = m * FAINT * Math.max(Math.expm1(plane[i]! / 255 * whole), 0); });
  if (o !== d.length) throw new Error('A cloud of debris is not whole'); return { line, texels };
}
/** Its two colours, stones and dust, in the channels. */
export const debrisColours = (sums: Sums) => [reflects([.93, .92, .90], sums), reflects([.95, .97, 1], sums)] as const;
