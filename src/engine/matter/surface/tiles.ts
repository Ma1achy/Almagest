/**
 * Matter kept instead of worked out again: squares of a flat pattern, made when first seen. For the families that are laid flat and do not
 * ask what happened at the point (grains, courses); years are put on afterwards, by mat_aged, so one tile serves every age. A tile has an
 * address in the plane of its pattern, never a repeat. What is not there yet is drawn straight from the row: no hole, no wait, the same surface.
 *
 * Two words a texel (8 bytes): slope of the normal along and across, roughness, shade; three shares (the fourth is what is left), openness.
 * The host does not use this yet: it binds `matter_tiles`, asks for tiles and runs the bake (docs/objects/materials.md says how).
 */
import { matterCode } from '../compose';
import { FAMILIES } from '../families/index';
import type { MaterialRow, Matter } from '../../../core/matter/types';

export const TILE = 128;
export const TILE_BYTES = TILE * TILE * 8;
export const TILED = new Set(['grains', 'courses']);
export const mayTile = (r: MaterialRow) => TILED.has(FAMILIES[r.family]!.id);

const unorm = (x: number) => Math.round(Math.min(Math.max(x, 0), 1) * 255), word = (a: number, b: number, c: number, d: number) => (unorm(a) | unorm(b) << 8 | unorm(c) << 16 | unorm(d) << 24) >>> 0;
/** `nu`, `nv`: parts of the normal along the two ways of the pattern. */
export const packTexel = (m: Matter, nu: number, nv: number): [number, number] => [word(0.5 + 0.5 * nu, 0.5 + 0.5 * nv, m.rough, 0.5 * m.shade), word(m.share[0], m.share[1], m.share[2], m.open)];
export function unpackTexel([a, b]: readonly [number, number]) {
  const at = (w: number, i: number) => (w >>> 8 * i & 255) / 255, share = [at(b, 0), at(b, 1), at(b, 2)];
  return { nu: 2 * at(a, 0) - 1, nv: 2 * at(a, 1) - 1, rough: at(a, 2), shade: 2 * at(a, 3), open: at(b, 3), share: [...share, Math.max(1 - share[0]! - share[1]! - share[2]!, 0)] };
}

export const tilesWgsl = /* wgsl */`
fn texel_pack(m: Matter, nu: f32, nv: f32) -> vec2u {
  return vec2u(pack4x8unorm(vec4f(0.5 + 0.5 * nu, 0.5 + 0.5 * nv, m.rough, 0.5 * m.shade)), pack4x8unorm(vec4f(m.share.xyz, m.open)));
}
// The surface a texel stands for, on a face with normal n; years come after, with mat_aged.
fn texel_matter(r: MaterialRow, n: vec3f, at: Flat, w: vec2u) -> Matter {
  let a = unpack4x8unorm(w.x);
  let b = unpack4x8unorm(w.y);
  var m = matter_of(r, n);
  let t = 2.0 * a.xy - 1.0;
  m.n = normalize(at.u * t.x + at.v * t.y + n * sqrt(max(1.0 - dot(t, t), 0.0025)));
  m.rough = a.z;
  m.shade = 2.0 * a.w;
  m.share = vec4f(b.xyz, max(1.0 - b.x - b.y - b.z, 0.0));
  m.open = b.w;
  return m;
}`;
/** Makes one tile a layer: `ask[i]` = row, place of the tile in the store, and the address of its corner (whole tiles) and its texel size. */
export const bakeCode = () => `${matterCode()}
${tilesWgsl}
struct Ask { row: u32, slot: u32, side: u32, spare: u32, corner: vec2i, texel: f32, spare2: f32 }
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> ask: array<Ask>;
@group(0) @binding(2) var<storage, read_write> matter_tiles: array<vec2u>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = ask[id.z];
  let q = (vec2f(a.corner) * ${TILE}.0 + vec2f(id.xy) + 0.5) * a.texel;
  var p = vec3f(q, 0.0);
  var n = vec3f(0.0, 0.0, 1.0);
  if (a.side == 1u) { p = vec3f(0.0, q); n = vec3f(1.0, 0.0, 0.0); }
  if (a.side == 2u) { p = vec3f(q.x, 0.0, q.y); n = vec3f(0.0, 1.0, 0.0); }
  let at = flat_of(p, n);
  let m = mat_young(material_row(a.row), p, n, a.texel, Cause(0.0, 0.5, n.z, 0.0));
  matter_tiles[a.slot * ${TILE * TILE}u + id.y * ${TILE}u + id.x] = texel_pack(m, dot(m.n, at.u), dot(m.n, at.v));
}`;

/** Side: axis the face looks along (0 z, 1 x, 2 y). Level: texels are 2^level mm wide. x, y: whole tiles from the item's origin. */
export interface TileAddress { row: number; side: 0 | 1 | 2; level: number; x: number; y: number }
export const texelM = (level: number) => 2 ** level / 1000;
/** Level whose texels are no wider than a pixel. */
export const levelOf = (fp: number) => Math.floor(Math.log2(Math.max(fp, 1e-6) * 1000) + 1e-9);
export const tileKey = (a: TileAddress) => `${a.row}/${a.side}/${a.level}/${a.x}/${a.y}`;

/** Which tiles are kept. No device in here: the host makes what `frame` returns and nothing else, so a frame never costs more than its share. */
export class TileStore {
  private readonly at = new Map<string, { slot: number; used: number }>();
  private readonly free: number[];
  private time = 0;
  /** `slots` tiles kept, at most `each` made in one frame. */
  constructor(readonly slots = 256, readonly each = 8) { this.free = Array.from({ length: slots }, (_, i) => slots - 1 - i); }
  get bytes(): number { return this.slots * TILE_BYTES; }
  slot(a: TileAddress): number | undefined { return this.at.get(tileKey(a))?.slot; }
  /** `asked`: tiles in the picture and the pixels each covers. Returns those to make now, most pixels first, ties by address. A tile in this picture is never thrown out for another. */
  frame(asked: readonly { tile: TileAddress; pixels: number }[]): { tile: TileAddress; slot: number }[] {
    this.time++;
    const want = new Map<string, { tile: TileAddress; pixels: number }>();
    for (const a of asked) { const key = tileKey(a.tile), had = this.at.get(key), before = want.get(key); if (had) had.used = this.time; else want.set(key, { tile: a.tile, pixels: a.pixels + (before?.pixels ?? 0) }); }
    const out: { tile: TileAddress; slot: number }[] = [];
    for (const [key, { tile }] of [...want].sort((a, b) => b[1].pixels - a[1].pixels || (a[0] < b[0] ? -1 : 1)).slice(0, this.each)) {
      const slot = this.free.pop() ?? this.oldest();
      if (slot === undefined) break;
      this.at.set(key, { slot, used: this.time }); out.push({ tile, slot });
    }
    return out;
  }
  private oldest(): number | undefined {
    let key = '', used = this.time;
    for (const [k, v] of this.at) if (v.used < used) { used = v.used; key = k; }
    const slot = this.at.get(key)?.slot;
    this.at.delete(key);
    return slot;
  }
  /** After a change of rows or the loss of the device. */
  clear(): void { for (const { slot } of this.at.values()) this.free.push(slot); this.at.clear(); }
}
