import { unreadable, type FileFault } from '../../../core/held-file';
import { attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import type { GiantMap, PieceMap } from './paint';
import { unwaved, waves, type WaveFault } from './wave';

/** Of cloud and dye the last places on their axes, of height the least and greatest km; then clearing and haze in it, 0 to 1, where `planes` is 5. */
export interface MapHead { rows: number; planes: number; cloud: number; dye: number; low: number; high: number }
export interface PackedMap extends MapHead { data: Uint8Array<ArrayBuffer> }
const HEAD = 6;
export function quantized(m: GiantMap, cloud: number, dye: number, planes: number): PackedMap {
  const n = 2 * m.rows * m.rows, F = m.data.length / n, data = new Uint8Array(n * planes); let low = Infinity, high = -Infinity;
  for (let i = 0; i < n; i++) { low = Math.min(low, m.data[i * F + 2]!); high = Math.max(high, m.data[i * F + 2]!); }
  const put = [(x: number) => x / cloud, (x: number) => x / dye, (x: number) => high > low ? (x - low) / (high - low) : 0, (x: number) => x, (x: number) => x];
  for (let c = 0; c < planes; c++) for (let i = 0; i < n; i++) data[c * n + i] = Math.round(255 * Math.min(Math.max(put[c]!(m.data[i * F + c]!), 0), 1));
  return { rows: m.rows, planes, cloud, dye, low, high, data };
}
const near = (a: number, b: number, c: number) => { const p = a + b - c, x = Math.abs(p - a), y = Math.abs(p - b), z = Math.abs(p - c); return x <= y && x <= z ? a : y <= z ? b : c; };
function through(d: Uint8Array, w: number, h: number, planes: number, back: boolean): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(d.length), from = back ? out : d;
  for (let p = 0; p < planes; p++) for (let y = 0, i = p * w * h; y < h; y++) for (let x = 0; x < w; x++, i++) { const g = near(x ? from[i - 1]! : 0, y ? from[i - w]! : 0, x && y ? from[i - w - 1]! : 0); out[i] = back ? d[i]! + g : d[i]! - g; }
  return out;
}
const piped = async (d: Uint8Array<ArrayBuffer>, by: GenericTransformStream) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(by)).arrayBuffer());
const compress = (data: Uint8Array<ArrayBuffer>) =>
  attemptAsync(() => piped(data, new CompressionStream('deflate-raw')), unreadable('compressed weather'));
export async function pack(m: PackedMap): Promise<Result<Uint8Array<ArrayBuffer>, FileFault>> {
  const body = await compress(through(m.data, 2 * m.rows, m.rows, m.planes, false));
  if (!body.ok) return body;
  const out = new Uint8Array(4 * HEAD + body.value.length);
  out.set(new Uint8Array(new Float32Array([m.rows, m.planes, m.cloud, m.dye, m.low, m.high]).buffer));
  out.set(body.value, 4 * HEAD);
  return succeeded(out);
}
const size = (n: number) => Number.isSafeInteger(n) && n > 0;
const expand = (file: ArrayBuffer, head: number) =>
  attemptAsync(() => piped(new Uint8Array(file, 4 * head), new DecompressionStream('deflate-raw')), unreadable('weather'));
export async function unpack(file: ArrayBuffer): Promise<Result<PackedMap, FileFault>> {
  const incomplete = (): Result<never, FileFault> => failed(unreadable('weather map')('A weather map is not whole'));
  if (file.byteLength < 4 * HEAD) return incomplete();
  const [rows, planes, cloud, dye, low, high] = new Float32Array(file, 0, HEAD) as unknown as [number, number, number, number, number, number];
  const body = await expand(file, HEAD);
  if (!body.ok) return body;
  if (!size(rows) || !size(planes) || body.value.length !== 2 * rows * rows * planes) return incomplete();
  const data = through(body.value, 2 * rows, rows, planes, true);
  return succeeded({ rows, planes, cloud, dye, low, high, data });
}
// source: tools/planetary/giant-pieces.py
export const STEPS = [11, 10, 8, 12] as const;
export interface PieceHead { nx: number; ny: number; planes: number; cloud: number; dye: number; low: number; high: number; km: number; radiusKm: number;   steps: number; axes: Float32Array }
export interface PackedPiece extends PieceHead { data: Uint8Array<ArrayBuffer> }
const PIECE = 19, WHOLE = 18;
export async function packWaves(m: PackedPiece): Promise<Result<Uint8Array<ArrayBuffer>, FileFault | WaveFault>> {
  const n = m.nx * m.ny, count = Math.min(m.planes, STEPS.length);
  const planes: Uint8Array[] = [];
  for (let c = 0; c < count; c++) {
    const plane = waves(Float32Array.from(m.data.subarray(c * n, (c + 1) * n)), m.nx, m.ny, STEPS[c]! * m.steps);
    if (!plane.ok) return plane;
    planes.push(plane.value);
  }
  const all = new Uint8Array(planes.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of planes) { all.set(p, o); o += p.length; }
  const head = new Float32Array([m.nx, m.ny, count, m.cloud, m.dye, m.low, m.high, m.km, m.radiusKm, m.steps, ...m.axes]);
  const body = await compress(all);
  if (!body.ok) return body;
  const out = new Uint8Array(4 * PIECE + body.value.length);
  out.set(new Uint8Array(head.buffer)); out.set(body.value, 4 * PIECE);
  return succeeded(out);
}
export function packPiece(m: PieceMap, cloud: number, dye: number, planes: number): Promise<Result<Uint8Array<ArrayBuffer>, FileFault | WaveFault>> {
  const n = m.nx * m.ny, data = new Uint8Array(n * planes); let low = Infinity, high = -Infinity; for (let i = 0; i < n; i++) { const h = m.data[5 * i + 2]!; low = Math.min(low, h); high = Math.max(high, h); }
  for (let c = 0; c < planes; c++) for (let i = 0; i < n; i++) { const x = m.data[5 * i + c]!; data[c * n + i] = Math.round(255 * Math.min(Math.max(c === 0 ? x / cloud : c === 1 ? x / dye : c === 2 ? (x - low) / (high - low) : x, 0), 1)); }
  return packWaves({ nx: m.nx, ny: m.ny, planes, cloud, dye, low, high, km: m.km, radiusKm: m.radiusKm, steps: planes > 3 ? 1 : .3, axes: new Float32Array([...m.centre, ...m.east, ...m.north]), data });
}
function pieceHead(file: ArrayBuffer, floats: number): PieceHead { const h = new Float32Array(file.slice(0, 4 * floats)), [nx, ny, planes, cloud, dye, low, high, km, radiusKm] = h as unknown as [number, number, number, number, number, number, number, number, number]; return { nx, ny, planes, cloud, dye, low, high, km, radiusKm, steps: floats === PIECE ? h[9]! : 0, axes: h.slice(floats - 9) }; }
export async function unpackPiece(file: ArrayBuffer): Promise<Result<PackedPiece, FileFault>> {
  const incomplete = (): Result<never, FileFault> => failed(unreadable('piece of weather')('A piece of weather is not whole'));
  if (file.byteLength < 4 * PIECE) return incomplete();
  const h = pieceHead(file, PIECE), n = h.nx * h.ny;
  const body = await expand(file, PIECE);
  if (!body.ok) return body;
  const d = body.value;
  if (!size(h.nx) || !size(h.ny) || !size(h.planes) || h.planes > STEPS.length || d.length < n * h.planes) return incomplete();
  const data = new Uint8Array(n * h.planes); let o = 0;
  for (let c = 0; c < h.planes; c++) { const { plane, used } = unwaved(d, o, h.nx, h.ny, STEPS[c]! * h.steps); o += used; for (let i = 0; i < n; i++) data[c * n + i] = Math.round(Math.min(Math.max(plane[i]!, 0), 255)); }
  if (o !== d.length) return incomplete();
  return succeeded({ ...h, data });
}
export function pieceLevels(m: PackedPiece): { size: [number, number]; data: Uint8Array<ArrayBuffer> }[] {
  const n = m.nx * m.ny; let now = new Uint8Array(4 * n), w = m.nx, h = m.ny; for (let c = 0; c < m.planes; c++) for (let i = 0; i < n; i++) now[4 * i + c] = m.data[c * n + i]!;
  const out: { size: [number, number]; data: Uint8Array<ArrayBuffer> }[] = [];
  for (;;) {
    out.push({ size: [w, h], data: now }); if (w < 2 || h < 2) return out;
    const W = w >> 1, H = h >> 1, o = new Uint8Array(4 * W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { const at = 4 * (2 * y * w + 2 * x) + c; o[4 * (y * W + x) + c] = now[at]! + now[at + 4]! + now[at + 4 * w]! + now[at + 4 * w + 4]! + 2 >> 2; }
    now = o; w = W; h = H;
  }
}
export async function unpackWhole(file: ArrayBuffer): Promise<Result<PackedPiece, FileFault>> {
  const incomplete = (): Result<never, FileFault> => failed(unreadable('whole weather piece')('A weather piece is incomplete'));
  if (file.byteLength < 4 * WHOLE) return incomplete();
  const h = pieceHead(file, WHOLE);
  if (!size(h.nx) || !size(h.ny) || !size(h.planes)) return incomplete();
  const body = await expand(file, WHOLE);
  if (!body.ok) return body;
  if (body.value.length !== h.nx * h.ny * h.planes) return incomplete();
  return succeeded({ ...h, data: through(body.value, h.nx, h.ny, h.planes, true) });
}
export function levels(m: PackedMap, radiusKm: number, steep = .35): { size: [number, number]; layers: Uint8Array<ArrayBuffer>[] }[] {
  const h = m.rows, w = 2 * h, n = w * h, dl = Math.PI / h, km = (m.high - m.low) / 255, H = (x: number, y: number) => m.planes > 2 ? m.data[2 * n + y * w + (x + w) % w]! * km : 0, layers = m.planes > 3 ? 2 : 1;
  let now = Array.from({ length: layers }, () => new Float32Array(4 * n));
  for (let y = 0; y < h; y++) {
    const across = 2 * dl * radiusKm * Math.max(Math.cos(-Math.PI / 2 + (y + .5) * dl), .03), a = Math.max(y - 1, 0), b = Math.min(y + 1, h - 1);
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = 4 * i; now[0]![o] = m.data[i]!; now[0]![o + 1] = m.data[n + i]!;
      const level = (s: number) => 255 * (.5 + .5 * Math.min(Math.max(s / steep, -1), 1)); now[0]![o + 2] = level((H(x + 1, y) - H(x - 1, y)) / across); now[0]![o + 3] = level((H(x, b) - H(x, a)) / ((b - a) * dl * radiusKm));
      if (layers > 1) { now[1]![o] = m.data[3 * n + i]!; now[1]![o + 1] = m.data[4 * n + i]!; }
    }
  }
  const out: { size: [number, number]; layers: Uint8Array<ArrayBuffer>[] }[] = [];
  for (let W = w, R = h; ; W >>= 1, R >>= 1) {
    out.push({ size: [W, R], layers: now.map(l => {
      const bytes = new Uint8Array(l.length);
      for (let i = 0; i < l.length; i++) bytes[i] = Math.round(l[i]!);
      return bytes;
    }) });
    if (R === 1) return out;
    now = now.map(l => { const o = new Float32Array(W * R); for (let y = 0; y < R / 2; y++) for (let x = 0; x < W / 2; x++) for (let c = 0; c < 4; c++) { const at = (2 * y * W + 2 * x) * 4 + c; o[(y * (W >> 1) + x) * 4 + c] = .25 * (l[at]! + l[at + 4]! + l[at + 4 * W]! + l[at + 4 * W + 4]!); } return o; });
  }
}
