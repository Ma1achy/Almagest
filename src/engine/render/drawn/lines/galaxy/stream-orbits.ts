import type { Params } from '../params';
import { Draws } from '../rng';
import { Stream } from './streams';

export interface StreamOrbit {
  R0: number;
  span: number;
  a0: number;
  tilt: number;
  mu: number;
}

export function streamCount(P: Params): number {
  return P.streams > 0.02 ? 1 + (P.streams > 0.6 ? 1 : 0) : 0;
}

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

export const streamWidth = (t: number, auto = false) =>
  auto ? 0.03 + 0.04 * Math.abs(t) : 0.03 + 0.3 * t * t;

export const litWidth = (o: StreamOrbit) => 0.5 * o.R0 * o.mu;
export const litOffset = (o: StreamOrbit) => (1.5 * o.R0 * o.mu) / Math.cbrt(2);

export function streamPoint(
  o: StreamOrbit,
  t: number,
  lat: number,
  lift: number,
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
