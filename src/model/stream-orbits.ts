/**
 * The stellar streams' orbits (ADR 0085, 0089, 0090): the arc a stream follows round the galaxy, and
 * the tilt of its plane out of the galaxy's. The streams' strokes (curves.ts), the halo stars that
 * trace them (the stipple kernel) and v21's pen-line streams (parts.ts) all read it, so a stream is
 * one thing drawn three ways. The picks are on the `parts` stream: `PartIndex.streams` (20) draws a
 * tile (unused here), the radius, the span and the start angle; `PartIndex.streamTilt` (40) the tilt.
 */
import type { Params } from '../core/params';
import { Draws } from '../core/rng';
import { Stream } from '../core/streams';

export interface StreamOrbit {
  R0: number;
  span: number;
  a0: number;
  tilt: number;
  /**
   * `mergerLit` (ADR 0131): (m/M)^(1/3) of the progenitor, its mass ratio to the host drawn
   * log-uniform in 1e-4 to 3e-3 (a globular cluster to a small dwarf), on `PartIndex.streamMass + q`
   */
  mu: number;
}

/** How many streams the parameters ask for (v21: one, two above 0.6). */
export function streamCount(P: Params): number {
  return P.streams > 0.02 ? 1 + (P.streams > 0.6 ? 1 : 0) : 0;
}

/** Stream q's orbit. */
export function streamOrbit(seed: number, q: number): StreamOrbit {
  const r = new Draws(seed, Stream.parts, 20 + q);
  r.f32();
  const R0 = 2.0 + 1.2 * r.f32();
  const span = 2.0 + 1.6 * r.f32();
  const a0 = r.f32() * 6.28;
  const tilt = 0.35 + 0.95 * new Draws(seed, Stream.parts, 40 + q).f32();
  const mu = Math.cbrt(Math.pow(10, -4 + 1.477 * new Draws(seed, Stream.parts, 60 + q).f32()));
  return { R0, span, a0, tilt, mu };
}

/** The band's width at `t`: v21's fan-out (0.03 + 0.3 t²), or a nearly constant 1–2% of the orbit (ADR 0112). */
export const streamWidth = (t: number, auto = false) =>
  auto ? 0.03 + 0.04 * Math.abs(t) : 0.03 + 0.3 * t * t;

/** `mergerLit`: the band's half-width (`lat` runs −1 to 1), so its full width is R0 (m/M)^(1/3). */
export const litWidth = (o: StreamOrbit) => 0.5 * o.R0 * o.mu;
/** `mergerLit`: the arms' offset off the orbit, 1.5 tidal radii, r_t = R0 (m/2M)^(1/3). */
export const litOffset = (o: StreamOrbit) => (1.5 * o.R0 * o.mu) / Math.cbrt(2);

/**
 * A point of stream q: `t` along its arc (0 to 1), `lat` across it and `lift` off its plane, both in
 * units of the band's width there, which is narrow at the progenitor and fans out along the orbit.
 */
export function streamPoint(
  o: StreamOrbit,
  t: number,
  lat: number,
  lift: number,
  /** `dynAuto` (ADR 0112): a nearly constant width, and `t` below 0 is the leading arm */
  auto = false,
  /**
   * `mergerLit` (ADR 0131): the width the tidal radius sets, w/r ≈ (m/M)^(1/3) (Johnston 1998; Erkal
   * et al. 2016), and the arms off the orbit by 1.5 tidal radii, r_t = r (m/2M)^(1/3) for a flat
   * rotation curve: the leading arm (t < 0, lower energy) inside it, the trailing arm outside
   * (Küpper et al. 2010). The orbit is circular, not v21's inward spiral.
   */
  lit = false,
): [number, number, number] {
  const width = lit ? litWidth(o) : streamWidth(t, auto);
  const ang = o.a0 + o.span * t;
  const R = lit
    ? o.R0 + Math.sign(t) * Math.min(1, Math.abs(t) / 0.1) * litOffset(o) + lat * width
    : o.R0 * (1 - 0.25 * t) + lat * width;
  const y = R * Math.sin(ang);
  const z0 = lift * width;
  return [
    R * Math.cos(ang),
    y * Math.cos(o.tilt) - z0 * Math.sin(o.tilt),
    y * Math.sin(o.tilt) + z0 * Math.cos(o.tilt),
  ];
}
