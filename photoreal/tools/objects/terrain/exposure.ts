// One camera for every view. The exposure is set by the light that falls, as with a hand-held meter, not by what is in the picture:
// an ordinary landscape (12.5 % on a meter) comes out middle grey whether the rest is snow or basalt. White snow then sits just below white, with its shading kept.
/** Luminance that is set to 1 under this light: that of a white card less the meter's own calibration. W or cd per m2 per sr. sun: beam on a surface facing it; sinEl: sine of its height; sky: light of the whole sky on level ground. */
export const whiteCard = (sun: number, sinEl: number, sky: number) => (sun * Math.max(sinEl, 0.5) + sky) / Math.PI / 1.5;   // 1.5: meters are calibrated to about 12 %, the card reflects 18 %; under a low sun the card is tilted half-way to it, as photographers do
/** Film-like curve on reflectance-like values (1 = white card): straight through the middle, a soft shoulder that reaches white only at about 5. */
export function curve(x: number): number { if (x <= 0) return 0; const t = x * x / (x + 0.012), a = 0.30, w = 1 - a; const y = t * 1.06; return y < a ? y : a + w * (1 - Math.exp(-(y - a) / w)); }
export const srgb = (y: number) => (y <= 0.0031308 ? 12.92 * y : 1.055 * Math.min(y, 1) ** (1 / 2.4) - 0.055);
/** Three linear values to 0..255 with the hue kept in the shoulder: mostly the curve of each channel, partly the curve of the brightest. */
export function print(r: number, g: number, b: number, dither: number, out: Uint8Array, o: number): void {
  const lo = Math.min(r, g, b); if (lo < 0) { const y = Math.max(0.2126 * r + 0.7152 * g + 0.0722 * b, 0), k = y / (y - lo + 1e-30); r = y + (r - y) * k; g = y + (g - y) * k; b = y + (b - y) * k; }
  const m = Math.max(r, g, b, 1e-9), c = curve(m) / m; for (let j = 0; j < 3; j++) { const x = j ? j > 1 ? b : g : r, y = 0.6 * curve(x) + 0.4 * x * c; out[o + j] = Math.max(0, Math.min(255, Math.round(255 * srgb(y) + dither - 0.5))); }
}
