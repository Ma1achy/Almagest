/**
 * How strong the hidden mark may be at each place. Marker and reader share this law: the reader weighs each place by what it
 * should hold there. Values are levels of 0 to 255 as stored.
 */
/** Root mean square of the brightness mark where nothing hides it. */
export const FLAT_Y = .4;
/** The same for the blue-yellow mark, in Cb: the eye is nearly blind to fine blue. */
export const FLAT_C = 1.3;
/** Share of the picture's own fine contrast that the mark may add. */
export const MASK_Y = .15, MASK_C = .1;
export const MOST_Y = 5, MOST_C = 5;
/** Dark places: less light to hide in, and screens show steps there. */
export const dark = (level: number) => level < 48 ? .55 + .45 * level / 48 : 1;
export const strengthY = (level: number, busy: number) => Math.min(MOST_Y, FLAT_Y * dark(level) + MASK_Y * busy);
export const strengthC = (level: number, busy: number) => Math.min(MOST_C, FLAT_C * dark(level) + MASK_C * busy);

/** Mean over a square of 2 r + 1, the edge repeated by leaving out what is outside. */
export function box(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const mid = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0; const o = y * w;
    for (let x = 0; x < Math.min(r, w); x++) { s += src[o + x]!; n++; }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { s += src[o + x + r]!; n++; }
      if (x - r > 0) { s -= src[o + x - r - 1]!; n--; }
      mid[o + x] = s / n;
    }
  }
  const s = new Float64Array(w); let n = 0;
  for (let y = 0; y < Math.min(r, h); y++) { for (let x = 0; x < w; x++) s[x]! += mid[y * w + x]!; n++; }
  for (let y = 0; y < h; y++) {
    if (y + r < h) { const o = (y + r) * w; for (let x = 0; x < w; x++) s[x]! += mid[o + x]!; n++; }
    if (y - r > 0) { const o = (y - r - 1) * w; for (let x = 0; x < w; x++) s[x]! -= mid[o + x]!; n--; }
    const o = y * w; for (let x = 0; x < w; x++) out[o + x] = s[x]! / n;
  }
  return out;
}
/**
 * Fine contrast (standard deviation) near each cell, taken as the least of the four sides, so that the quiet side of an edge
 * and the sky round a star count as quiet. `more`: variance inside the cells, or nothing.
 */
export function busyness(level: Float32Array, w: number, h: number, wide: number, more?: Float32Array): Float32Array {
  const low = box(level, w, h, wide), v = new Float32Array(level.length);
  for (let i = 0; i < v.length; i++) { const d = level[i]! - low[i]!; v[i] = d * d + (more ? .5 * more[i]! : 0); }
  const q = Math.max(1, Math.round(wide / 2)), a = box(v, w, h, q), out = new Float32Array(v.length);
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - q) * w, down = Math.min(h - 1, y + q) * w;
    for (let x = 0; x < w; x++) {
      const l = Math.max(0, x - q), r = Math.min(w - 1, x + q);
      out[y * w + x] = Math.sqrt(Math.max(0, Math.min(a[up + l]!, a[up + r]!, a[down + l]!, a[down + r]!)));
    }
  }
  return out;
}
