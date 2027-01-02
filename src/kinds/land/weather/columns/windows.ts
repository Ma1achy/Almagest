import { SKY_BUFFER_BYTES } from '../../../../engine/render/memory/room';
import { wgslPart } from '../../../../engine/render/gpu/wgsl-modules';
import reader from '../../../../engine/render/volume/clouds/pages.wgsl?raw';
import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { broken, type Result } from '../../../../core/result';
import finish from './finish.wgsl?raw';
import wide from './wide.wgsl?raw';
import windowed from './window.wgsl?raw';
import type { Storm, Stormy } from '../core';
import { frameAt, WORDS, type SheetAt, type Vector3 } from '../march/sky';
import { columnCode, type Grown, pageCode } from './pages';

export const INNER = 120, RIM = 4, ACROSS = INNER + 2 * RIM;
export type WeatherFault = { kind: 'weather'; cause: unknown };
export interface Source {
  fineWide: number;
  landWide: number;
  radiusKm: number;
  hours: number;
  grown?: Grown;
  storms: readonly Storm[];
  cut(fine: Box, land: Box): Promise<Result<{ fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> }, WeatherFault>>;
  stormy(s: SheetAt, x: number, y: number, across: number): Promise<Result<Stormy, WeatherFault>>;
}
export interface Box { x: number; y: number; w: number; h: number }

export function dirOn(s: SheetAt, radiusKm: number, i: number, j: number): Vector3 {
  const [e, n] = frameAt(s.c), tx = 2 * s.half / s.size, x = (i + 0.5 - s.size / 2) * tx / radiusKm, y = (j + 0.5 - s.size / 2) * tx / radiusKm, t = Math.hypot(x, y), k = t < 1e-12 ? 1 : Math.sin(t) / t, v = s.c.map((c, q) => c * Math.cos(t) + e[q]! * x * k + n[q]! * y * k), l = Math.hypot(...v);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
}
export function windowOf(s: SheetAt, radiusKm: number, x0: number, y0: number, across: number, wideMap: number, more: number, reachKm = 0): Box {
  const high = wideMap / 2, lons: number[] = [], lats: number[] = [], N = 16;
  for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) { const d = dirOn(s, radiusKm, x0 + a * (across - 1) / N, y0 + b * (across - 1) / N); lons.push(Math.atan2(d[1], d[0])); lats.push(Math.asin(Math.min(Math.max(d[2], -1), 1))); }
  const pad = reachKm / radiusKm + 2 * across * s.half / s.size / radiusKm / N, low = Math.max(Math.min(...lats) - pad, -Math.PI / 2), top = Math.min(Math.max(...lats) + pad, Math.PI / 2), row = (la: number) => (0.5 - la / Math.PI) * high - 0.5;
  const y = Math.max(Math.floor(row(top)) - more, 0), h = Math.min(Math.ceil(row(low)) + more + 1, high) - y, thin = Math.cos(Math.max(Math.abs(low), Math.abs(top)));
  const mid = lons[(N / 2) * (N + 1) + N / 2]!, off = lons.map(l => { const q = l - mid; return q - 2 * Math.PI * Math.round(q / (2 * Math.PI)); }), side = pad / Math.max(thin, 1e-3), from = Math.min(...off) - side, to = Math.max(...off) + side;
  if (thin < 0.02 || to - from > 0.9 * 2 * Math.PI) return { x: 0, y, w: wideMap, h };
  const col = (o: number) => ((mid + o) / (2 * Math.PI) + 0.5) * wideMap - 0.5, x = Math.floor(col(from)) - more, w = Math.ceil(col(to)) + more + 1 - x;
  return w >= wideMap ? { x: 0, y, w: wideMap, h } : { x: ((x % wideMap) + wideMap) % wideMap, y, w, h };
}
export function windowInputs(sheet: SheetAt, source: Source, x: number, y: number, across: number) {
  const f = windowOf(sheet, source.radiusKm, x, y, across, source.fineWide, 3);
  const l = windowOf(sheet, source.radiusKm, x, y, across, source.landWide, 2, 50);
  const data = new ArrayBuffer(64);
  new Int32Array(data).set([x, y, across, 0, f.x, f.y, f.w, f.h, l.x, l.y, l.w, l.h]);
  new Float32Array(data).set([source.fineWide, source.landWide], 12);
  return { f, l, data };
}
export function cut(map: Float32Array, wideMap: number, stride: number, pick: number, b: Box): Float32Array<ArrayBuffer> {
  const o = new Float32Array(b.w * b.h * pick);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const from = ((b.y + y) * wideMap + (b.x + x) % wideMap) * stride; for (let k = 0; k < pick; k++) o[(y * b.w + x) * pick + k] = map[from + k]!; }
  return o;
}
export function reaches(q: Storm, s: SheetAt, radiusKm: number, x: number, y: number): boolean { const d = dirOn(s, radiusKm, x + ACROSS / 2, y + ACROSS / 2), far = Math.acos(Math.min(d[0] * q.c[0] + d[1] * q.c[1] + d[2] * q.c[2], 1)) * radiusKm; return far < q.reachKm + ACROSS * 2 * s.half / s.size; }
export const mapCodes = () => ({ 'cloud-window': pageCode + windowed, 'cloud-columns': columnCode(), 'cloud-finish': latticeWgsl + pageCode + finish.replace('// #place pageHeights', wgslPart(reader, 'pageHeights')), 'cloud-wide': wide });
export const ROOM = SKY_BUFFER_BYTES, ROOMS = 3;
export const wordRooms = (bytes: number) => { if (bytes > ROOM * ROOMS) broken('more maps than three buffers hold'); return Array.from({ length: ROOMS }, (_, i) => Math.max(Math.min(bytes - i * ROOM, ROOM), 32)); };
export const pageBytes = (size: number) => size * size * WORDS * 4;
