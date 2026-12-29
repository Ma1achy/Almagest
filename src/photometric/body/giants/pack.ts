/** Weather maps of giants as files: the maker's own numbers (paint.ts) in steps of a 255th, each less what the texels before it foretell, deflated. */
import type { GiantMap, PieceMap } from './paint';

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
/** A piece for close views: the same planes behind a head of its size and place. */
export async function packPiece(m: PieceMap, cloud: number, dye: number, planes: number): Promise<Uint8Array<ArrayBuffer>> {
  const n = m.nx * m.ny, data = new Uint8Array(n * planes); let low = Infinity, high = -Infinity; for (let i = 0; i < n; i++) { const h = m.data[5 * i + 2]!; low = Math.min(low, h); high = Math.max(high, h); }
  for (let c = 0; c < planes; c++) for (let i = 0; i < n; i++) { const x = m.data[5 * i + c]!; data[c * n + i] = Math.round(255 * Math.min(Math.max(c === 0 ? x / cloud : c === 1 ? x / dye : c === 2 ? (x - low) / (high - low) : x, 0), 1)); }
  const head = new Float32Array([m.nx, m.ny, planes, cloud, dye, low, high, m.km, m.radiusKm, ...m.centre, ...m.east, ...m.north]), body = await piped(through(data, m.nx, m.ny, planes, false), new CompressionStream('deflate-raw')), out = new Uint8Array(4 * head.length + body.length);
  out.set(new Uint8Array(head.buffer)); out.set(body, 4 * head.length); return out;
}
export interface PackedPiece { nx: number; ny: number; planes: number; cloud: number; dye: number; low: number; high: number; km: number; radiusKm: number; axes: Float32Array; data: Uint8Array<ArrayBuffer> }
export async function unpackPiece(file: ArrayBuffer): Promise<PackedPiece> {
  const h = new Float32Array(file.slice(0, 72)), [nx, ny, planes, cloud, dye, low, high, km, radiusKm] = h as unknown as [number, number, number, number, number, number, number, number, number], data = through(await piped(new Uint8Array(file, 72), new DecompressionStream('deflate-raw')), nx, ny, planes, true);
  if (data.length !== nx * ny * planes) throw new Error('A piece of weather is not whole');
  return { nx, ny, planes, cloud, dye, low, high, km, radiusKm, axes: h.slice(9), data };
}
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
    out.push({ size: [W, R], layers: now.map(l => Uint8Array.from(l, v => Math.round(v))) });
    if (R === 1) return out;
    now = now.map(l => { const o = new Float32Array(W * R); for (let y = 0; y < R / 2; y++) for (let x = 0; x < W / 2; x++) for (let c = 0; c < 4; c++) { const at = (2 * y * W + 2 * x) * 4 + c; o[(y * (W >> 1) + x) * 4 + c] = .25 * (l[at]! + l[at + 4]! + l[at + 4 * W]! + l[at + 4 * W + 4]!); } return o; });
  }
}
