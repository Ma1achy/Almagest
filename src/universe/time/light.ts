import { cellIndex } from '../rows';
// From a member of a family to its record, its light, and the 64 bytes a renderer takes.
import { type Name, uniform } from '../census/chance';
import { galaxy, type Galaxy } from '../census/galaxy';
import { BAND_NAMES, BANDS, NB } from '../census/starlight';
import { ENTRY_BYTES, LOG_STEP, LOG_ZERO, type GalaxyRecord, type Vec3 } from '../interface';
import { exp, log } from '../det';
import { direction, type Member, type Moment } from '../catalogue/members';

export const recordOf = (m: Member, t: Moment): Galaxy =>
  galaxy({ name: m.name, path: m.path, t: t.t, infall: m.from?.t, host: m.from && m.from.t < t.t ? m.into!.mass(t.z) : undefined });

const LNB = BAND_NAMES.map(b => Math.log(BANDS[b]));
/** AB zero of the r-band Sun. */
export const SUN = 4.65;
/** Mean share that hydrogen lets through between a galaxy at z and a camera at zCam, for a wavelength (um) at the camera:
 *  Lyman alpha to delta lines, Madau 1995 (from memory). Beside the galaxy nothing is lost. */
export function hydrogen(um: number, z: number, zCam = 0) {
  let tau = 0;
  const at = um * (1 + zCam);
  for (const [line, a] of LINES) { const x = at / line; if (x < 1 + z && x > 1 + zCam) tau += a * x ** 3.46; }
  // past the last line hardly anything is left over a long way
  const x = at / 0.0912, near = Math.max(1 + zCam, x);
  if (x < 1 + z) tau += 0.25 * x ** 3 * Math.max(0, (1 + z) ** 0.46 - near ** 0.46) + 3 * Math.min(1, (z - near + 1) / 0.3);
  return tau ? Math.exp(-tau) : 1;
}
const LINES = [[0.1216, 0.0036], [0.1026, 0.0017], [0.0973, 0.0012], [0.095, 0.00093]] as const;
/** Light at a rest wavelength (um) from the eight bands: straight in log against log. Units of the record. */
export function lightAt(light: ArrayLike<number>, at: number, um: number) {
  const x = Math.log(um);
  let i = 0;
  while (i < NB - 2 && LNB[i + 1]! < x) i++;
  const a = Math.log(Math.max(1e-9, light[at + i]!)), b = Math.log(Math.max(1e-9, light[at + i + 1]!));
  // beyond the ends the last slope goes on, held to a sane one
  const f = Math.max(-1.5, Math.min(1.4, (x - LNB[i]!) / (LNB[i + 1]! - LNB[i]!)));
  return Math.exp(a + (b - a) * f);
}
/** Observed r magnitude. `ratio` = scale factor there over that of the camera (at most 1); d: luminosity distance, Mpc. */
export function magnitudeOf(light: ArrayLike<number>, at: number, ratio: number, d: number, z: number) {
  return SUN - 2.5 * Math.log10(lightAt(light, at, 0.6166 * ratio) / ratio * hydrogen(0.6166, z, ratio * (1 + z) - 1)) + 5 * Math.log10(d) + 25;
}

const KINDS = ['spiral', 'barred spiral', 'lenticular', 'elliptical', 'irregular', 'clumpy', 'compact', 'merger', 'disc'] as const;
export const kindNumber = (k: Galaxy['kind']) => KINDS.indexOf(k);

/** Power beyond the eight bands. All laws from memory unless said; docs/universe-catalogue.md lists them. */
export function beyond(g: Galaxy) {
  // starlight that dust took, band by band (Lsun(r)-units of F_nu; nu L_nu of the Sun at r is 0.71 Lsun)
  let taken = 0;
  for (let i = 0; i < NB - 1; i++) {
    const a = BAND_NAMES[i]!, b = BAND_NAMES[i + 1]!, nu = (q: typeof a) => (g.light[q] - g.seen[q]) * 0.6166 / BANDS[q];
    taken += 0.5 * (nu(a) + nu(b)) * Math.log(BANDS[b] / BANDS[a]) * 0.71;
  }
  // dust temperature against redshift and place on the main sequence (Schreiber et al. 2018)
  const temperature = 32.9 + 4.6 * (Math.min(g.z, 6) - 2) + 10 * Math.max(-0.5, Math.min(1, g.offset)) * 0.5;
  return {
    dustPower: taken, dustTemperature: Math.max(12, temperature),
    // Murphy et al. 2011: sfr = 6.35e-29 L(1.4 GHz, erg/s/Hz); fainter in dwarfs, which lose their fast electrons
    radio: g.sfr / 6.35e-29 * 1e-7 * Math.min(1, (g.stars / 1e9) ** 0.3),
    // Lehmer et al. 2010, 2-10 keV: old binaries by mass, young ones by star formation
    xray: 9.05e28 * g.stars + 1.62e39 * g.sfr,
    nucleus: g.activeErg,
  };
}
export const axisOf = (n: Name): Vec3 => direction(n, 80);
export const turnOf = (n: Name) => uniform(n, 82);

const put = (x: number) => x > 0 ? Math.max(1, Math.min(65535, Math.round(LOG_STEP * (Math.log10(x) + LOG_ZERO)))) : 0;
const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x)));
/** Fixed parts of an entry; place and shift are written by `placeEntry`. */
export function packEntry(g: Galaxy, out: DataView, o: number, merging: boolean) {
  const old = g.byAge, r = 4, ball = old[3 * NB + r]! * g.bulge, disc = old[3 * NB + r]! - ball, mid = old[2 * NB + r]!, young = old[r]! + old[NB + r]!;
  out.setUint16(o + 18, (g.satellite ? 1 : 0) | (merging ? 2 : 0) | (g.hi + g.h2 < 0.02 * g.stars ? 4 : 0) | kindNumber(g.kind) << 4 | 255 << 8, true);
  out.setUint32(o + 20, g.name.lo, true);
  const [x, y, z] = axisOf(g.name), s = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let u = x / s, v = y / s;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; v = b; }
  out.setInt16(o + 24, Math.round(u * 32767), true); out.setInt16(o + 26, Math.round(v * 32767), true);
  out.setUint16(o + 28, Math.floor(turnOf(g.name) * 65536), true);
  out.setUint16(o + 32, put(ball), true); out.setUint16(o + 34, put(disc), true); out.setUint16(o + 36, put(mid), true); out.setUint16(o + 38, put(young), true);
  const age = byte((Math.log10(Math.max(1e6, g.age * 1e9)) - 6) * 60), metals = byte((g.metals + 2) * 80);
  out.setUint8(o + 40, age); out.setUint8(o + 41, byte((Math.log10(Math.max(1e6, g.lightAge * 1e9)) - 6) * 60)); out.setUint8(o + 42, metals); out.setUint8(o + 43, metals);
  out.setUint16(o + 44, put(g.bulgeRadius * 1000), true); out.setUint16(o + 46, put(1678 * g.discScale), true);
  out.setUint8(o + 48, byte(g.thickness * 255)); out.setUint8(o + 49, byte(g.spheroidAxis * 255)); out.setUint8(o + 50, byte(g.armStrength * 255)); out.setUint8(o + 51, byte(g.barLength / g.discScale / 2 * 255));
  const b = beyond(g);
  out.setUint8(o + 52, byte(g.av * 20)); out.setUint8(o + 53, byte(g.birthAv * 20)); out.setUint8(o + 54, byte(b.dustTemperature)); out.setUint8(o + 55, g.arms);
  out.setUint16(o + 56, put(b.dustPower), true); out.setUint16(o + 58, put(b.radio), true); out.setUint16(o + 60, put(b.xray / 1e30) , true); out.setUint16(o + 62, put(b.nucleus / 1e30), true);
}
export function placeEntry(out: DataView, o: number, cell: Vec3, offset: Vec3, z: number, fade: number) {
  for (let a = 0; a < 3; a++) out.setInt32(o + 4 * a, cellIndex(cell[a]!), true);
  for (let a = 0; a < 3; a++) out.setUint16(o + 12 + 2 * a, Math.max(0, Math.min(65535, Math.floor((offset[a]! + 0.5) * 65536))), true);
  out.setUint16(o + 30, Math.max(0, Math.min(65535, Math.round(log(Math.max(1e-6, 1 + z)) / Math.LN2 * 5000))), true);
  out.setUint8(o + 19, byte(fade * 255));
}
export const readFlux = (out: DataView, o: number, word: number) => { const v = out.getUint16(o + word, true); return v ? 10 ** (v / LOG_STEP - LOG_ZERO) : 0; };
export { ENTRY_BYTES, exp, log };
export type { GalaxyRecord };
