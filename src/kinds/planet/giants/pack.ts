/** Weather maps of giants as files: the maker's own numbers (paint.ts) in steps of a 255th, each less what the texels before it foretell, deflated. */
import type { GiantMap, PieceMap } from './paint';
import { unwaved, waves } from './wave';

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
export async function pack(m: PackedMap): Promise<Uint8Array<ArrayBuffer>> {
  const body = await piped(through(m.data, 2 * m.rows, m.rows, m.planes, false), new CompressionStream('deflate-raw')), out = new Uint8Array(4 * HEAD + body.length);
  out.set(new Uint8Array(new Float32Array([m.rows, m.planes, m.cloud, m.dye, m.low, m.high]).buffer)); out.set(body, 4 * HEAD); return out;
}
export async function unpack(file: ArrayBuffer): Promise<PackedMap> {
  const [rows, planes, cloud, dye, low, high] = new Float32Array(file.slice(0, 4 * HEAD)) as unknown as [number, number, number, number, number, number];
  const data = through(await piped(new Uint8Array(file, 4 * HEAD), new DecompressionStream('deflate-raw')), 2 * rows, rows, planes, true);
  if (data.length !== 2 * rows * rows * planes) throw new Error('A weather map is not whole');
  return { rows, planes, cloud, dye, low, high, data };
}
/** Steps of the waves of a piece's planes, 255ths of their whole. Beside the piece without loss its light differs by less than the eye tells (tools/planetary/giant-pieces.py). */
export const STEPS = [11, 10, 8, 12] as const;
export interface PieceHead { nx: number; ny: number; planes: number; cloud: number; dye: number; low: number; high: number; km: number; radiusKm: number; /** Its steps over STEPS: less for a piece with little grain in it. */ steps: number; axes: Float32Array }
export interface PackedPiece extends PieceHead { data: Uint8Array<ArrayBuffer> }
const PIECE = 19, WHOLE = 18;
/** A piece for close views: its planes as waves (wave.ts) behind a head of its size and place. The grain of the haze in clearings is left out: the shader takes its mean. */
export async function packWaves(m: PackedPiece): Promise<Uint8Array<ArrayBuffer>> {
  const n = m.nx * m.ny, count = Math.min(m.planes, STEPS.length);
  const planes = Array.from({ length: count }, (_, c) => waves(Float32Array.from(m.data.subarray(c * n, (c + 1) * n)), m.nx, m.ny, STEPS[c]! * m.steps)), all = new Uint8Array(planes.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of planes) { all.set(p, o); o += p.length; }
  const head = new Float32Array([m.nx, m.ny, count, m.cloud, m.dye, m.low, m.high, m.km, m.radiusKm, m.steps, ...m.axes]), body = await piped(all, new CompressionStream('deflate-raw')), out = new Uint8Array(4 * PIECE + body.length); out.set(new Uint8Array(head.buffer)); out.set(body, 4 * PIECE); return out;
}
export function packPiece(m: PieceMap, cloud: number, dye: number, planes: number): Promise<Uint8Array<ArrayBuffer>> {
  const n = m.nx * m.ny, data = new Uint8Array(n * planes); let low = Infinity, high = -Infinity; for (let i = 0; i < n; i++) { const h = m.data[5 * i + 2]!; low = Math.min(low, h); high = Math.max(high, h); }
  for (let c = 0; c < planes; c++) for (let i = 0; i < n; i++) { const x = m.data[5 * i + c]!; data[c * n + i] = Math.round(255 * Math.min(Math.max(c === 0 ? x / cloud : c === 1 ? x / dye : c === 2 ? (x - low) / (high - low) : x, 0), 1)); }
  return packWaves({ nx: m.nx, ny: m.ny, planes, cloud, dye, low, high, km: m.km, radiusKm: m.radiusKm, steps: planes > 3 ? 1 : .3, axes: new Float32Array([...m.centre, ...m.east, ...m.north]), data });
}
function pieceHead(file: ArrayBuffer, floats: number): PieceHead { const h = new Float32Array(file.slice(0, 4 * floats)), [nx, ny, planes, cloud, dye, low, high, km, radiusKm] = h as unknown as [number, number, number, number, number, number, number, number, number]; return { nx, ny, planes, cloud, dye, low, high, km, radiusKm, steps: floats === PIECE ? h[9]! : 0, axes: h.slice(floats - 9) }; }
export async function unpackPiece(file: ArrayBuffer): Promise<PackedPiece> {
  const h = pieceHead(file, PIECE), n = h.nx * h.ny, d = await piped(new Uint8Array(file, 4 * PIECE), new DecompressionStream('deflate-raw')), data = new Uint8Array(n * h.planes); let o = 0;
  for (let c = 0; c < h.planes; c++) { const { plane, used } = unwaved(d, o, h.nx, h.ny, STEPS[c]! * h.steps); o += used; for (let i = 0; i < n; i++) data[c * n + i] = Math.round(Math.min(Math.max(plane[i]!, 0), 255)); }
  if (o !== d.length) throw new Error('A piece of weather is not whole');
  return { ...h, data };
}
/** A piece for the graphics card and every smaller row of it: cloud, dye, height, clearing. */
export function pieceLevels(m: PackedPiece): { size: [number, number]; data: Uint8Array<ArrayBuffer> }[] {
  const n = m.nx * m.ny; let now = new Uint8Array(4 * n), w = m.nx, h = m.ny; for (let c = 0; c < m.planes; c++) for (let i = 0; i < n; i++) now[4 * i + c] = m.data[c * n + i]!;
  const out: { size: [number, number]; data: Uint8Array<ArrayBuffer> }[] = [];
  for (;;) {
    out.push({ size: [w, h], data: now }); if (w < 2 || h < 2) return out;
    const W = w >> 1, H = h >> 1, o = new Uint8Array(4 * W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { const at = 4 * (2 * y * w + 2 * x) + c; o[4 * (y * W + x) + c] = now[at]! + now[at + 4]! + now[at + 4 * w]! + now[at + 4 * w + 4]! + 2 >> 2; }
    now = o; w = W; h = H;
  }
}
/** A piece as it was first written, without loss, each texel less what those before it foretell. */
export async function unpackWhole(file: ArrayBuffer): Promise<PackedPiece> { const h = pieceHead(file, WHOLE); return { ...h, data: through(await piped(new Uint8Array(file, 4 * WHOLE), new DecompressionStream('deflate-raw')), h.nx, h.ny, h.planes, true) }; }
/** Four numbers a texel for the graphics card, and every smaller row of halves: cloud, dye, slopes of the tops east and north (rise over run, half is level); in a second layer clearing and the haze in it. `steep`: the slope that 0 and 255 stand for. */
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
