/** What a person sees standing there, dark adapted: grey, coarse, soft patches lost in the sky, only stars above the eye's limit. A sketch by known
 * limits, not a model of sight; the curve from light to screen is ours. */
import { ARCSEC2_PER_SR, BANDS, clamp, dex, log10, luminance } from './light';
import { gather, type View } from './expose';
import type { Gear } from './gear';
import { eyeLimit } from './eye';
import type { Picture } from './develop';

/** An even 7 mm opening that covers the same field as a camera, `across` points wide, answering to V. */
export const eyeGear = (across: number, like: Gear): Gear => {
  const pixelUm = like.sensor.width * like.sensor.pixelUm / across;
  return { name: 'eye', longestS: 1, mount: { kind: 'fixed' }, optics: { apertureM: .007, focalM: like.optics.focalM, transmission: 1, blurUm: pixelUm * .55 }, sensor: { name: 'eye', width: across, height: Math.round(across * like.sensor.height / like.sensor.width), pixelUm, qe: [BANDS.V.through], gains: [{ label: '', readE: 0, fullE: 1e9, ePerStep: 1 }], bits: 16, offset: 0, darkE: 0, darkAtC: 0, darkDoublesC: 6 } };
};
function blur(a: Float32Array, w: number, h: number, r: number) {
  let src = a;
  for (const [n, m, step, line] of [[h, w, 1, w], [w, h, w, 1]] as const) {
    const out = new Float32Array(a.length);
    for (let j = 0; j < n; j++) { let sum = 0; const at = (i: number) => src[j * line + clamp(i, 0, m - 1) * step]!; for (let i = -r; i <= r; i++) sum += at(i); for (let i = 0; i < m; i++) { out[j * line + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } }
    src = out;
  }
  return src;
}
export function eyePicture(v: View): Picture {
  const quiet = gather({ ...v, stars: [], exposure: { seconds: .1, count: 1 } }), { width: w, height: h, rate } = quiet, g = v.gear;
  // From electrons a second back to V a square arc second, by a surface of known brightness.
  const per = quiet.sky[0]! / dex(-.4 * vSky(v)), wide = blur(rate, w, h, Math.round(w / 14)), soft = blur(blur(rate, w, h, 2), w, h, 2), rgb = new Uint8Array(w * h * 3), screen = new Float32Array(w * h);
  const vOf = (r: number) => -2.5 * log10(Math.max(1e-9, r / per));
  for (let i = 0; i < w * h; i++) {
    const c = quiet.hidden?.[i] ? 0 : soft[i]! / wide[i]! - 1, seen = Math.sign(c) * Math.max(0, Math.abs(c) - .05), cd = luminance(vOf(wide[i]!));
    screen[i] = (quiet.hidden?.[i] ? .35 : 1) * .012 * Math.sqrt(cd / 1.7e-4) * (1 + 1.2 * seen);
  }
  const mid = vOf(wide[(h >> 1) * w + (w >> 1)]!), limit = eyeLimit(mid), some = gather({ ...v, stars: v.stars.filter(s => s.v < limit), glows: [], horizon: undefined, exposure: { seconds: .1, count: 1 } }), none = gather({ ...v, stars: [], glows: [], horizon: undefined, exposure: { seconds: .1, count: 1 } });
  const faint = dex(-.4 * limit), oneStar = some.spread.peak, area = quiet.sky[0]! / dex(-.4 * vSky(v)) / ((g.sensor.pixelUm * 1e-6 / g.optics.focalM) ** 2 * ARCSEC2_PER_SR);
  for (let i = 0; i < w * h; i++) {
    const d = quiet.hidden?.[i] ? 0 : Math.max(0, some.rate[i]! - none.rate[i]!) / (area * faint * oneStar), y = clamp(screen[i]! + .05 * d ** .6, 0, 1), s = 255 * (y <= .0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - .055);
    rgb[3 * i] = Math.round(s * .95); rgb[3 * i + 1] = Math.round(s * .98); rgb[3 * i + 2] = Math.round(s);
  }
  return { width: w, height: h, rgb };
}
import { surfaceMagnitude } from './light';
import { fromHorizontal, toHorizontal } from './sky/ephemeris';
/** Sky in the middle of the view, V. */
function vSky(v: View) { const h = 'altDeg' in v.aim ? v.aim : toHorizontal(v.aim, v.place, v.jd); void fromHorizontal; return surfaceMagnitude(v.night.toward({ altDeg: Math.max(1, h.altDeg), azDeg: h.azDeg }).all); }
