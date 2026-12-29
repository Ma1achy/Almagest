/** A place inside a gas giant as its old maker read it (tools/planetary/deep-site.py): gas, haze, decks, and pages of weather, eight numbers a cell: decks 0 to 2, storm, dye, lean east and north, haze. */
export interface PageHead { n: number; bits: number; lo: number[]; hi: number[]; /** One place in so many cells each way. */ step: number; cells: number; cell: number }
export interface SiteHead { world: string; lon: number; lat: number; u: number; radiusKm: number; storm: number; seed: number; hazeG: number; z0: number; dz: number; zb: number; zt: number; pole: number[]; top: number; deep: number; rows: number; decks: number; ring: number; numbers: number; pages: PageHead[]; lam: number[] }
export interface Site { head: SiteHead; /** Star 8, bolt 8, rows of 50, decks of 6, substances of 18, ring. */ numbers: Float32Array<ArrayBuffer>; pages: Float32Array<ArrayBuffer>[] }
export async function readSite(file: ArrayBuffer): Promise<Site> {
  const v = new DataView(file); if (v.getUint32(0) !== 0x64656570) throw new Error('This is no place inside a giant');
  const long = v.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 8, long))) as SiteHead, b = new Uint8Array(await new Response(new Blob([file.slice(8 + long)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const n = head.numbers, bytes = new Uint8Array(4 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) bytes[4 * i + k] = b[k * n + i]!;
  let o = 4 * n; const pages = head.pages.map(p => {
    const m = p.n * p.n, wide = p.bits > 8, all = new Float32Array(8 * m), top = 2 ** p.bits - 1;
    for (let c = 0; c < 8; c++) for (let y = 0, i = 0; y < p.n; y++) for (let x = 0, q = 0; x < p.n; x++, i++) { const at = c * m + i; q = wide ? q + b[o + at]! + 256 * b[o + 8 * m + at]! & 0xffff : q + b[o + at]! & 0xff; all[8 * i + c] = p.lo[c]! + (p.hi[c]! - p.lo[c]!) * q / top; }
    o += 8 * m * (wide ? 2 : 1); return all;
  });
  return { head, numbers: new Float32Array(bytes.buffer), pages };
}
const spline = (t: number): [number, number, number, number] => [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];
/** A page at `cells` a side over the same ground: finer by a smooth curve through its places, or wider by means. */
export function pageAt(p: Float32Array, n: number, cells: number): Float32Array<ArrayBuffer> {
  if (cells <= n) { const k = n / cells, o = new Float32Array(8 * cells * cells); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = 8 * (Math.floor(y / k) * cells + Math.floor(x / k)), b = 8 * (y * n + x); for (let c = 0; c < 8; c++) o[a + c]! += p[b + c]! / k / k; } return o; }
  const k = n / cells, line = Array.from({ length: cells }, (_, i) => { const g = (i + .5) * k - .5, j = Math.floor(g); return { at: [-1, 0, 1, 2].map(d => Math.min(Math.max(j + d, 0), n - 1)), w: spline(g - j) }; }), half = new Float32Array(8 * n * cells), o = new Float32Array(8 * cells * cells);
  for (let y = 0; y < n; y++) for (let x = 0; x < cells; x++) { const { at, w } = line[x]!; for (let c = 0; c < 8; c++) { let s = 0; for (let d = 0; d < 4; d++) s += w[d]! * p[8 * (y * n + at[d]!) + c]!; half[8 * (y * cells + x) + c] = s; } }
  for (let y = 0; y < cells; y++) { const { at, w } = line[y]!; for (let x = 0; x < cells; x++) for (let c = 0; c < 8; c++) { let s = 0; for (let d = 0; d < 4; d++) s += w[d]! * half[8 * (at[d]! * cells + x) + c]!; o[8 * (y * cells + x) + c] = s; } }
  return o;
}
