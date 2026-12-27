import common from '../paint/common.wgsl?raw';
import oilWgsl from '../paint/oil.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { Anchors } from '../placement/anchors';
import { noise3, unit } from '../placement/chance';
import { seated, type SeatSkin } from '../placement/seated';

export const COATS = [{ long: 58, wide: 18, times: 2.6 }, { long: 27, wide: 8, times: 1.35 }, { long: 14, wide: 4.4, times: .7 }, { long: 18, wide: 5.6, times: .3 }] as const;
export const oilShader = () => resolveWgslModule('oil.wgsl', { 'common.wgsl': common, 'oil.wgsl': oilWgsl });
/** Words a record: place 3, rank (or minus how much has grown, for a seat that knows); way it runs 3, size; number, bits (0-1 coat, 2: a direction in the sky, not a place), 2 free. */
export const WORDS = 12;
/** Share of the ranks that is counted on the page: any first part of them lies evenly, so a third tells the whole. */
export const COUNTED = .35;
export interface OilRecords { data: Float32Array<ArrayBuffer>;   start: number[]; count: number[] }
export const coatOf = (id: number) => Math.min(3, Math.floor(unit(id, 30) * 4));

/**
 * The galaxy's strokes run with the turning disc, a little inwards. Coat by coat, and in each coat by rank: who
 * lies on whom never changes, and a new stroke comes on top of the old ones. For a worker: some 0.1 s for 160 000.
 */
export function oilRecords(a: Anchors): OilRecords {
  const n = a.n, key = new Float64Array(n), order = new Uint32Array(n), data = new Float32Array(new ArrayBuffer(4 * WORDS * Math.max(1, n))), u = new Uint32Array(data.buffer), count = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { const c = coatOf(a.id[i]!); order[i] = i; key[i] = 2 * c + a.rank[i]!; count[c]!++; } order.sort((p, q) => key[p]! - key[q]! || p - q);
  for (let k = 0; k < n; k++) { const i = order[k]!, o = WORDS * k, x = a.x[i]!, y = a.y[i]!, r = Math.hypot(x, y) + 1e-3; data.set([x, y, a.z[i]!, a.rank[i]!, (-y - .24 * x) / r, (x - .24 * y) / r, 0, a.big[i] ? .8 : 1], o); u[o + 8] = a.id[i]!; u[o + 9] = coatOf(a.id[i]!); }
  return { data, count, start: [0, count[0]!, count[0]! + count[1]!, count[0]! + count[1]! + count[2]!] };
}

const FACES = [0, 1, 2, 3, 4, 5].map(k => ({ u: 4 * k - 1, v: -1, size: 2, id: 9000 + k }));
export const INSIDE: SeatSkin = { roots: FACES, scale: .72, nearest: .98, normal: p => [-p[0], -p[1], -p[2]], place: (u, v) => { const k = Math.floor((u + 1) / 4), U = u - 4 * k, q = [[1, U, v], [-1, v, U], [v, 1, U], [U, -1, v], [U, v, 1], [v, U, -1]][k] ?? [0, 0, 1], l = Math.hypot(...q); return [q[0]! / l, q[1]! / l, q[2]! / l]; } };
export function skyRecords(rows: ArrayLike<number>, focal: number, cx: number, cy: number, w: number, h: number, unitPx: number): OilRecords {
  const f: number[] = [], bits: number[] = [], start = [0, 0, 0, 0], count = [0, 0, 0, 0], deep = Math.max(0, Math.log2(focal / (2.9 * h))), low = Math.floor(deep), part = deep - low, swing = (x: number, y: number, z: number) => { const at = (k: number) => { const f = 5 * 2 ** k; return noise3(41, x * f, y * f, z * f); }; return at(low) * (1 - part) + at(low + 1) * part; },   see = (p: readonly [number, number, number]) => { const at = (k: number) => rows[k]! * p[0] + rows[k + 1]! * p[1] + rows[k + 2]! * p[2], z = -at(6), s = focal / (Math.abs(z) < 1e-6 ? 1e-6 : z); return [cx + at(0) * s, cy + at(3) * s, z, 1] as const; };
  for (const coat of [0, 1]) { start[coat] = bits.length / 2; const c = COATS[coat]!, size = 1.15; seated({ w, h, focal, eye: [0, 0, 0], see }, INSIDE, coat, c.times * (coat ? .3 : 1) / (c.long * c.wide * .8 * (unitPx * size) ** 2), s => {
      const [x, y, z] = s.at, q = Math.hypot(x, y) || 1, sway = 2.6 * swing(x, y, z), a = Math.cos(sway), b = Math.sin(sway); f.push(x, y, z, -s.grown, -y / q * a - z * x / q * b, x / q * a - z * y / q * b, q * b, size, 0, 0, 0, 0); bits.push(s.id, coat | 4); }, () => 1, 1); count[coat] = bits.length / 2 - start[coat]!; }
  const data = Float32Array.from(f), u = new Uint32Array(data.buffer); for (let i = 0; i < bits.length; i += 2) { u[6 * i + 8] = bits[i]!; u[6 * i + 9] = bits[i + 1]!; } return { data, start, count };
}
