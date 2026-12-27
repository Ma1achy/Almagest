// Sand as wind lays it: great dunes with a straight slip face, lesser dunes that ride only their long side, and ripples
// that keep to wind and slope. X runs with the wind, Y across it, both in metres; heights in metres.
//
// Rules. Sand stands at 33 degrees: a slip face is as long as its own height asks for, whatever the spacing (SEARCH 32-34).
// Ripples lie across the push on the grains, which is wind less a part of the slope, so their crests turn on a dune's flank;
// about 17 degrees on a slope of 10 (Howard 1977, SEARCH). None form on a slip face, where sand slides instead. Coarse grains
// gather in troughs, and coarse sand makes longer ripples.
import { mix, sat, shown, smooth } from '../../planet-surfaces/core.ts';
import { flat } from '../../terrain/noise.ts';

/** Slope of sand at rest. */ export const REPOSE = 0.649;
/** Turn of ripples with slope: tan 17 / tan 10. */ const TURN = 1.73;
/** Share of the height that a dune's spacing gives. */ const RISE = 1 / 12.5;
/** What the last call found. lee: 1 on a slip face; up: way up the long side, 0..1; trough: 1 between dunes; coarse: share of coarse sand. */
export const sand = { h: 0, lee: 0, up: 0, trough: 0, coarse: 0, lost: 0 };
/** Height, slip face, way up and full height of the last dune asked for. */
export const one = { z: 0, lee: 0, up: 0, H: 0 };
const phase = (X: number, Y: number, L: number, s: number) => X / L + 0.75 * flat(X / (8 * L), Y / (4.2 * L), s) + 0.27 * flat(X / (2.7 * L), Y / (1.25 * L), s + 1);
/** One train of dunes, crests across X. Sets `one`. tall: height over the usual. */
export function train(X: number, Y: number, L: number, tall: number, s: number): void {
  const e = 0.03 * L, p = phase(X, Y, L, s), gx = (phase(X + e, Y, L, s) - p) / e, gy = (phase(X, Y + e, L, s) - p) / e, span = 1 / Math.max(Math.hypot(gx, gy), 0.35 / L), t = p - Math.floor(p);
  const A = sat(0.62 + 0.42 * flat(X / (2.2 * L), Y / (1.6 * L), s + 2)),      // crests rise, sink and end: linked crescents, not lines
     H = L * RISE * tall * A, lee = Math.min(0.5, H / (REPOSE * span) + 1e-6); one.H = H;
  if (t < 1 - lee) { const u = t / (1 - lee); one.up = u; one.lee = 0; one.z = H * (0.5 * u * u * (3 - 2 * u) + 0.5 * u * u); }
  else { one.up = 1; one.lee = 1; one.z = H * (1 - (t - 1 + lee) / lee); }
}
/** Ripple across X of wavelength l: long side, short side. 0..1 */
const ripple = (x: number) => { const t = x - Math.floor(x); return t < 0.68 ? smooth(0, 0.72, t) : smooth(1, 0.66, t); };
/** A sand sea. L: spacing of the great dunes; turn: 0 one wind, 1 winds that swing through the year and pile long ridges along their mean. */
export function sea(X: number, Y: number, L: number, turn: number, texel: number, s: number): void {
  const o = sand; o.h = o.lee = o.trough = o.coarse = o.lost = 0; o.up = 0.5; const w1 = shown(L * 0.6, texel); if (w1 <= 0) { o.lost = 0.02; return; }
  train(X, Y, L, 1, s); let z = one.z, lee = one.lee, up = one.up;
  if (turn > 0) {      // long ridges: two sides that take the slip face by turns, crest wandering
    const M = 1.25 * L, y = Y / M + 0.42 * flat(X / (3.1 * M), Y / (3 * M), s + 11) + 0.09 * flat(X / (0.55 * M), Y / (2 * M), s + 12), t = y - Math.floor(y), k = 0.5 + 0.12 * flat(X / (0.62 * M), Y / (2 * M), s + 13), a = t < k ? t / k : (1 - t) / (1 - k), H = M * RISE * 1.15 * sat(0.8 + 0.25 * flat(X / (2.2 * M), Y / (2 * M), s + 14)), foot = 0.3, q = sat((a - foot) / (1 - foot)), v = H * (0.35 * q + 0.65 * q ** 1.8), steep = smooth(0.62, 0.78, q) * (t < k ? 1 : 0);
    z = mix(z, v, turn); lee = turn > 0.5 ? steep : lee; up = mix(up, q, turn);
  }
  const low = smooth(0.36, 0.08, up) * (1 - lee); o.lee = lee; o.up = up; o.trough = low; let h = w1 * z;
  // lesser dunes: only on the long side, dying out before the crest; in some places none at all
  const L2 = L / 10.5, w2 = shown(L2 * 0.6, texel), here = smooth(-0.5, 0.6, flat(X / (2.3 * L), Y / (1.6 * L), s + 21)), env = (1 - lee) * smooth(0.0, 0.16, up) * smooth(1.0, 0.8, up) * here;
  if (env > 0) { if (w2 > 0) { train(X, Y + 0.18 * X, L2, 0.72, s + 31); h += w2 * env * one.z; if (env > 0.35 && one.lee) o.lee = Math.max(o.lee, w2); } if (w2 < 1) o.lost += (1 - w2 * w2) * 0.012 * env; }
  // small ones, some 12 m apart, where coarse sand lies in the lows, in patches
  const L3 = 12, w3 = shown(L3 * 0.6, texel), patch = low * smooth(0.2, 1.1, flat(X / 210, Y / 150, s + 22)); if (patch > 0) { if (w3 > 0) { train(X, Y - 0.1 * X, L3, 0.75, s + 41); h += w3 * patch * one.z; if (patch > 0.5 && one.lee) o.lee = Math.max(o.lee, w3); } if (w3 < 1) o.lost += (1 - w3 * w3) * 0.012 * patch; }
  const big = h; o.coarse = sat(low * 0.9 + 0.35 * patch);
  const f = 1 - o.lee;
  if (texel < 0.8) {
    // the push on the grains is wind less slope: phase taken from X less a share of the height turns the crests by the right angle
    const Q = X - TURN * big;
    if (f > 0) {
      const bend = 0.5 * flat(X / 1.9, Y / 0.8, s + 51) + 1.3 * flat(X / 9, Y / 5, s + 52), a = 0.75 + 0.35 * flat(X / 2.7, Y / 1.9, s + 53), c = o.coarse;
      const v1 = shown(0.11 * 0.7, texel), v2 = shown(0.33 * 0.7, texel), v3 = shown(2.1 * 0.5, texel);
      if (v1 > 0) h += v1 * f * (1 - smooth(0.3, 0.7, c)) * 0.0062 * a * ripple(Q / 0.11 + bend);
      if (v2 > 0) h += v2 * f * smooth(0.3, 0.7, c) * 0.021 * a * ripple(Q / 0.33 + 0.7 * bend);
      if (v3 > 0) { const m = low * smooth(0.0, 0.8, flat(X / 31, Y / 23, s + 54)); if (m > 0) h += v3 * f * m * 0.13 * ripple(Q / 2.1 + 0.55 * flat(X / 7, Y / 3.6, s + 55) + 0.8 * flat(X / 33, Y / 14, s + 56)); }
    }
    // sand that slid: tongues down the face, a hand deep at most
    if (o.lee > 0) { const v = shown(1.1, texel); if (v > 0) h += v * o.lee * 0.035 * flat(X / 7, Y / 1.1, s + 57); }
  }
  if (texel > 0.03) o.lost += 0.006 * f * (1 - shown(0.1, texel) ** 2);
  o.h = h - 0.32 * RISE * L;
}
