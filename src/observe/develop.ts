/** A plain development: numbers to colours on a screen, with nothing hidden: dark level off, white of daylight, one curve. */
import { SUNLIGHT, WAVES, clamp, dex } from './light';
import { answer, type Gear } from './gear';
import { darkRate } from './gear';
import type { Raw } from './expose';

export interface Picture { width: number; height: number; /** 8 bits, red, green, blue. */ rgb: Uint8Array }
const lobe = (x: number, at: number, a: number, b: number) => Math.exp(-.5 * ((x - at) / (x < at ? a : b)) ** 2);
/** The eye's three curves (Wyman, Sloan and Shirley 2013), for photons. */
const XYZ = WAVES.map(n => { const k = 550 / n; return [k * (1.056 * lobe(n, 599.8, 37.9, 31) + .362 * lobe(n, 442, 16, 26.7) - .065 * lobe(n, 501.1, 20.4, 26.2)), k * (.821 * lobe(n, 568.8, 46.9, 40.5) + .286 * lobe(n, 530.9, 16.3, 31.1)), k * (1.217 * lobe(n, 437, 11.8, 36) + .681 * lobe(n, 459, 26, 13.8))] as const; });
const SRGB = [[3.2406, -1.5372, -.4986], [-.9689, 1.8758, .0415], [.0557, -.204, 1.057]] as const;
const toScreen = (s: ArrayLike<number>) => { const xyz = [0, 1, 2].map(k => XYZ.reduce((a, c, i) => a + c[k]! * s[i]!, 0)); return SRGB.map(r => r[0] * xyz[0]! + r[1] * xyz[1]! + r[2] * xyz[2]!); };
function solve3(a: number[][], b: number[]) {
  const m = a.map((r, i) => [...r, b[i]!]);
  for (let i = 0; i < 3; i++) { let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(m[j]![i]!) > Math.abs(m[p]![i]!)) p = j; [m[i], m[p]] = [m[p]!, m[i]!]; for (let j = 0; j < 3; j++) if (j !== i) { const k = m[j]![i]! / m[i]![i]!; for (let q = i; q < 4; q++) m[j]![q]! -= k * m[i]![q]!; } }
  return m.map((r, i) => r[3]! / r[i]!);
}
/** From balanced sensor colours to screen colours: least squares over smooth spectra, held so that sunlight stays white. */
export function colourMatrix(g: Gear): { white: number[]; matrix: number[][] } {
  const a = answer(g), sense = (s: ArrayLike<number>) => a.map(q => q.reduce((t, x, i) => t + x * s[i]!, 0)), white = sense(SUNLIGHT).map(x => 1 / x), white2 = toScreen(SUNLIGHT);
  const set = [...[420, 450, 480, 510, 540, 570, 600, 630].flatMap(c => [40, 90].map(wd => WAVES.map((n, i) => SUNLIGHT[i]! * (.15 + Math.exp(-.5 * ((n - c) / wd) ** 2))))), Array.from(SUNLIGHT)];
  const xs = set.map(s => sense(s).map((x, i) => x * white[i]!)), ys = set.map(s => toScreen(s).map((y, i) => y / white2[i]!));
  const matrix = [0, 1, 2].map(k => {
    const A = [0, 1, 2].map(i => [0, 1, 2].map(j => xs.reduce((t, x) => t + x[i]! * x[j]!, i === j ? 1e-4 : 0))), row = solve3(A, [0, 1, 2].map(i => xs.reduce((t, x, n) => t + x[i]! * ys[n]![k]!, 0))), sum = row.reduce((p, q) => p + q, 0);
    return row.map(x => x / sum);
  });
  return { white, matrix };
}
const gamma = (x: number) => x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055;

export interface DevelopOptions {
  /** Share of the plain sky taken off, 0 to 1. */ skyOff?: number;
  /** Brightness on the screen of the median pixel, 0 to 1 in light. */ middle?: number;
  /** How hard faint light is lifted; 1: hardly. */ lift?: number;
  /** Take out the darkening to the corners, as a flat frame does. */ flat?: (x: number, y: number) => number;
  /** Do not take the sky's colour for grey. */ keepColour?: boolean;
  /** Fixed light for white, electrons a second a pixel of green: for pictures to be set side by side. */ whiteAt?: number;
  airC?: number;
}
/** Colour sensors: each square of four pixels becomes one. */
export function develop(raw: Raw, o: DevelopOptions = {}): Picture {
  const { gear: g, exposure: e } = raw, s = g.sensor, gain = g.sensor.gains[e.gain ?? 0]!, bayer = s.qe.length === 3, d = bayer ? 2 : 1, w = Math.floor(raw.width / d), h = Math.floor(raw.height / d);
  const dark = darkRate(s, o.airC ?? 10), rate = (x: number, y: number) => ((raw.steps[y * raw.width + x]! - s.offset) * gain.ePerStep / e.seconds - dark) / (o.flat?.(x + raw.x0, y + raw.y0) ?? 1);
  const light = new Float32Array(w * h * 3), { white, matrix } = bayer ? colourMatrix(g) : { white: [1, 1, 1], matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, k = 1 / white[1]!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x * d, Y = y * d, c = bayer ? [rate(X, Y) * white[0]! * k, (rate(X + 1, Y) + rate(X, Y + 1)) / 2, rate(X + 1, Y + 1) * white[2]! * k] : Array(3).fill(rate(X, Y));
    for (let q = 0; q < 3; q++) light[(y * w + x) * 3 + q] = c[q]!;
  }
  const mid = [0, 1, 2].map(c => { const a: number[] = []; for (let i = c; i < light.length; i += 3 * Math.max(1, Math.floor(w * h / 20000))) a.push(light[i]!); return a.sort((p, q) => p - q)[a.length >> 1]!; });
  const off = mid.map(m => (o.skyOff ?? 0) * m), left = mid.map((m, i) => m - off[i]!), grey = (left[0]! + 2 * left[1]! + left[2]!) / 4;
  const lift = o.lift ?? 1, aim = o.middle ?? .03, scale = o.whiteAt ? 1 / o.whiteAt : aim / Math.max(1e-9, (o.skyOff ? .25 * mid[1]! : grey)), rgb = new Uint8Array(w * h * 3), soft = Math.asinh(lift);
  for (let i = 0; i < w * h; i++) {
    const c = [0, 1, 2].map(q => (light[i * 3 + q]! - off[q]!) * scale), m = matrix.map(r => r[0]! * c[0]! + r[1]! * c[1]! + r[2]! * c[2]!), y = Math.max(1e-6, .25 * m[0]! + .6 * m[1]! + .15 * m[2]!), t = Math.asinh(lift * y) / soft / y, over = Math.max(1, ...m.map(x => x * t)), fade = clamp((over - 1) / 2, 0, 1);
    for (let q = 0; q < 3; q++) { const x = Math.max(0, m[q]! * t); rgb[i * 3 + q] = Math.round(255 * gamma(clamp((1 - fade) * x / over + fade, 0, 1))); }
  }
  return { width: w, height: h, rgb };
}
/** The numbers as written, 16 bits, rounded: for other programs. */
export const numbers = (raw: Raw) => Uint16Array.from(raw.steps, x => clamp(Math.round(x), 0, 65535));
void dex;
