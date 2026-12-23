// From linear light to a picture: veiling glare of a real lens, then a film-like curve with the colour kept in the highlights' fall-off.
/** A share `k` of all light spread over a wide skirt (three box-blurred scales), energy conserved apart from the frame's edge. */
export function glare(a: Float32Array, W: number, H: number, k = 0.045): void {
  const s = 4, w = Math.ceil(W / s), h = Math.ceil(H / s), lo = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let j = 0; j < 3; j++) { let v = 0, c = 0; for (let q = 0; q < s; q++) for (let p = 0; p < s; p++) { const X = x * s + p, Y = y * s + q; if (X < W && Y < H) { v += a[(Y * W + X) * 3 + j]!; c++; } } lo[(y * w + x) * 3 + j] = v / c; }
  const sum = new Float32Array(lo.length); let cur = lo;
  for (const [r, q] of [[2, 0.5], [9, 0.3], [40, 0.2]] as const) { const R = Math.max(1, Math.round(r * W / 1600)); for (let t = 0; t < 3; t++) cur = box(box(cur, w, h, R, true), w, h, R, false); for (let i = 0; i < sum.length; i++) sum[i]! += q * cur[i]!; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(w - 1.001, (x + 0.5) / s - 0.5)), v = Math.max(0, Math.min(h - 1.001, (y + 0.5) / s - 0.5)), i = u | 0, j = v | 0, f = u - i, g = v - j; for (let c = 0; c < 3; c++) { const z = (sum[(j * w + i) * 3 + c]! * (1 - f) + sum[(j * w + i + 1) * 3 + c]! * f) * (1 - g) + (sum[((j + 1) * w + i) * 3 + c]! * (1 - f) + sum[((j + 1) * w + i + 1) * 3 + c]! * f) * g, o = (y * W + x) * 3 + c; a[o] = a[o]! * (1 - k) + k * z; } }
}
function box(a: Float32Array, w: number, h: number, r: number, across: boolean): Float32Array {
  const o = new Float32Array(a.length), n = across ? w : h, m = across ? h : w, st = across ? 3 : 3 * w, ro = across ? 3 * w : 3;
  for (let q = 0; q < m; q++) for (let c = 0; c < 3; c++) { const b = q * ro + c, at = (i: number) => a[b + st * (i < 0 ? 0 : i >= n ? n - 1 : i)]!; let s = 0; for (let i = -r; i <= r; i++) s += at(i); for (let i = 0; i < n; i++) { o[b + st * i] = s / (2 * r + 1); s += at(i + r + 1) - at(i - r); } }
  return o;
}
export function tone(rgb: Float32Array, exposure: number): Uint8Array {
  const out = new Uint8Array(rgb.length);
  for (let i = 0; i < rgb.length; i += 3) {
    let r = rgb[i]! * exposure, g = rgb[i + 1]! * exposure, b = rgb[i + 2]! * exposure; const lo = Math.min(r, g, b); if (lo < 0) { const y = Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, 0), k = y / (y - lo + 1e-30); r = y + (r - y) * k; g = y + (g - y) * k; b = y + (b - y) * k; }
    for (let j = 0; j < 3; j++) { const x = (j ? j > 1 ? b : g : r) * 0.72, y = x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), s = y <= 0.0031308 ? 12.92 * y : 1.055 * Math.min(y, 1) ** (1 / 2.4) - 0.055; out[i + j] = Math.max(0, Math.min(255, Math.round(255 * s + ((Math.imul(i + j, 2654435761) >>> 24) / 256 - 0.5)))); }
  }
  return out;
}
