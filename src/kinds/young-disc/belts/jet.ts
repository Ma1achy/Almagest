/** The solved jet of a young star that all discs share (`jet` of planet-discs-3/light.py): both sides joined at the star, three groups of lines. Packed by tools/birth/pack-jet.py. */
export interface JetPiece {
  /** Along the axis, then across. */ cells: [number, number, number]; /** Size of a cell, units of the flow. */ dx: number; half: Uint16Array<ArrayBuffer>;
  /** What the stored numbers are multiplied by for `lum` suns in lines within 300 au of the star. */ lightOf(lum: number, unit: number): number;
}
/** Head of a file: 64-bit numbers nx, ny, nz, dx, then for each slice along the axis the sum of all its stored light; then bytes, three for each cell with x fastest: light is (byte / 255)^4. */
export function readJet(b: ArrayBuffer): JetPiece {
  const [nx, ny, nz, dx] = [...new Float64Array(b, 0, 4)] as [number, number, number, number], sums = new Float64Array(b, 32, nx).slice(), v = new Uint8Array(b, 32 + 8 * nx), n = nx * ny * nz, half = new Uint16Array(4 * n), of = Uint16Array.from({ length: 256 }, (_, i) => toHalf((i / 255) ** 4));
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) half[4 * i + k] = of[v[3 * i + k]!]!;
  return { cells: [nx, ny, nz], dx, half, lightOf: (lum, unit) => { const w = dx * unit; let s = 0; for (let i = 0; i < nx; i++) if (Math.abs(i + .5 - nx / 2) * w < 300) s += sums[i]!; return lum * 5.2e-4 / (s * w ** 3); } };
}
/** Read when the first disc with a jet comes. */
export async function loadJet(): Promise<JetPiece> {
  const r = await fetch(new URL('../flow/jet.gz', import.meta.url));
  if (!r.ok || !r.body) throw new Error(`The jet did not come: ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  // Some servers unpack it on the way.
  return readJet(b[0] === 0x1f && b[1] === 0x8b ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b.buffer);
}
const F = new Float32Array(1), W = new Uint32Array(F.buffer);
/** Half float, for numbers no larger than 65504. */
export function toHalf(x: number): number { F[0] = x; const v = W[0]!, s = v >>> 16 & 0x8000, e = (v >>> 23 & 255) - 112, m = v & 0x7fffff; return e >= 31 ? s | 0x7bff : e <= 0 ? s | Math.round(Math.abs(x) * 16777216) : Math.min(s | 0x7bff, s | (e << 10) + (m + 0x1000 >> 13)); }
