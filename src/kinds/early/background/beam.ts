/** The galaxies of the deep field, a piece of the beam at a time: the engine's own on the light cone, as discs with their clumps (lightcone.py and scenes.py _deep of cloud/early-universe). In a worker. */
import { NOW, placeOf } from '../../../universe/catalogue/index';
import { ageAt } from '../../../universe/time/cosmology';
import { dimming, readEntries, spectrumAt, type Seen } from '../../../universe/sky/index';
import { DEEP, DEEP_CAMERA, WEIGHT, neutralAt } from '../deep';
import { discRows } from '../web/flight';
import { held } from '../web/map';
import { clumps, through } from '../gas/young/stars';

const SECONDS = 206264.8, NJY = 3630.78, PX = DEEP.arcsec / DEEP.wide;
/** nJy at a wavelength, um, as it comes in. */
export const fluxOf = (s: Seen, mpc: number, um: number): number => spectrumAt(s, um / (1 + s.z)) * through(um, s.z, neutralAt(s.z)) * dimming(mpc, s.z) * NJY * s.fade;
/** By kind (light.ts, KINDS): how much of the light lies in clumps. */
const CLUMPY = [.1, .1, 0, 0, .6, .85, .3, .6, .15] as const;
/** Discs of one galaxy: place in shares of the picture, half-light radius in points of the old one, flatness, roll, light in red, green and blue. */
export function discsOf(s: Seen): number[][] {
  const [x, y, z] = s.at, mpc = Math.hypot(x, y, z), half = [DEEP.arcsec, DEEP.arcsec * 9 / 16], px = .5 + y / x * SECONDS / half[0]!, py = .5 - z / x * SECONDS / half[1]!; if (px < -.05 || px > 1.05 || py < -.05 || py > 1.05) return [];
  const f = [fluxOf(s, mpc, 4.44), fluxOf(s, mpc, 2), .5 * (fluxOf(s, mpc, .9) + fluxOf(s, mpc, 1.15))].map((v, b) => v * WEIGHT[b]!), kpc = Math.max(s.discKpc * (1 - s.ball[4]!) + s.ballKpc * s.ball[4]!, 1e-3), size = kpc * 1e-3 * (1 + s.z) / mpc * SECONDS / PX;
  // the long side lies across the axis as it is seen; to the right is y, as in the old picture, down is -z
  const e = [x / mpc, y / mpc, z / mpc], face = Math.abs(s.axis[0] * e[0]! + s.axis[1] * e[1]! + s.axis[2] * e[2]!), flat = s.kind === 3 ? Math.max(.5, s.round) : Math.max(.12, s.flat), q = Math.sqrt(flat ** 2 + (1 - flat ** 2) * face ** 2), roll = Math.atan2(s.axis[1], s.axis[2]);
  const big = size > 2.2, clumpy = CLUMPY[s.kind] ?? .1, share = big ? .1 + .55 * clumpy : 0, body = [px, py, Math.hypot(size, .45), q, roll, ...f.map(v => v * (1 - share))]; if (!big) return [body];
  const k = clumps({ id: String(BigInt(s.name[0]) << 32n | BigInt(s.name[1])), z: s.z, t: ageAt(s.z), re: kpc, vrot: 150, clumpy, thick: flat, quiet: 0, Ms: 0, sfr: 0, mu: 0, settled: 0, auv: 0, lagn: 0, red: 0, bar: 0, arms: 0 }), all = k.reduce((a, c) => a + c[4]!, 0), ca = Math.cos(roll), sa = Math.sin(roll), blue = [.7, 1, 1.35];
  return [body, ...k.map(c => { const u = c[0]! / kpc * size, v = c[1]! / kpc * size * q; return [px + (u * ca - v * sa) / DEEP.wide, py + (u * sa + v * ca) / (DEEP.wide * 9 / 16), Math.max(c[3]! / kpc * size, .5), 1, 0, ...f.map((w, b) => w * c[4]! / all * share * blue[b]!)]; })];
}
export function beamOf({ seed, from, to }: { seed: number; from: number; to: number }): { rows: Float32Array<ArrayBuffer> } {
  const apex = placeOf([0, 0, 0]), half = DEEP.arcsec / 2 * Math.hypot(1, 9 / 16) * 1.03 / SECONDS, e = held(seed).sky.look({ ...NOW, s: 1, apex, axis: [1, 0, 0], cosHalf: Math.cos(half), chi: [from, to], cut: { flux: DEEP.faint } });
  return { rows: discRows(DEEP_CAMERA, readEntries(e, apex, 1e5).flatMap(discsOf), DEEP.wide) };
}
