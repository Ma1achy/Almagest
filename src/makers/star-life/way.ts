import { PHYSICS } from './constants';
import { CRUISE_PUSH_MPS2, turnHeightM } from './flight';
import { clampRange, sqrtExact } from './random';
import type { V3 } from './surface-noise';

// source: free: a dipole weaker than this gives no line to follow; then a full cell goes straight up from where it is, away from the light
const LEAST_FIELD_G = 0.5;
export interface WayAsk { readonly luminosityW: number; readonly radiusM: number; readonly fieldG: number; readonly pole: V3; readonly orbitM: number; readonly planetAngleRad: number; readonly yearS: number; readonly side: 1 | -1 }
export interface WayPoint { readonly atM: V3; readonly timeS: number; readonly speedMps: number }

const plus = (a: V3, b: V3, k: number): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const long = (a: V3): number => sqrtExact(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const unit = (a: V3): V3 => { const l = Math.max(long(a), 1e-30); return [a[0] / l, a[1] / l, a[2] / l]; };

function stretch(from: V3, to: V3, startS: number, pieces: number): WayPoint[] {
  const way = plus(to, from, -1), farM = long(way), wholeS = 2 * sqrtExact(farM / CRUISE_PUSH_MPS2);
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const t = wholeS * i / pieces, gone = t < wholeS / 2 ? CRUISE_PUSH_MPS2 * t * t / 2 : farM - CRUISE_PUSH_MPS2 * (wholeS - t) ** 2 / 2;
    return { atM: plus(from, way, gone / farM), timeS: startS + t, speedMps: CRUISE_PUSH_MPS2 * Math.min(t, wholeS - t) };
  });
}
const PIECES = 48, MEETS = 6;
const planetAt = ({ orbitM, planetAngleRad, yearS }: WayAsk, timeS: number): V3 => { const a = planetAngleRad + 2 * Math.PI * timeS / yearS; return [orbitM * Math.cos(a), orbitM * Math.sin(a), 0]; };

export function wayOut(ask: WayAsk): readonly WayPoint[] {
  const start: V3 = ask.fieldG >= LEAST_FIELD_G ? plus([0, 0, 0], unit(ask.pole), ask.side) : [Math.cos(ask.planetAngleRad), Math.sin(ask.planetAngleRad), 0], foot = plus([0, 0, 0], start, ask.radiusM), top = plus([0, 0, 0], start, turnHeightM(ask.luminosityW));
  const up = ask.fieldG >= LEAST_FIELD_G ? stretch(foot, top, 0, PIECES) : [{ atM: foot, timeS: 0, speedMps: 0 }], turn = up.at(-1)!;
  let meet = planetAt(ask, turn.timeS);
  for (let i = 0; i < MEETS; i++) meet = planetAt(ask, turn.timeS + 2 * sqrtExact(long(plus(meet, turn.atM, -1)) / CRUISE_PUSH_MPS2));
  return [...up, ...stretch(turn.atM, meet, turn.timeS, PIECES).slice(1)];
}
export function wayBack(ask: WayAsk): readonly WayPoint[] {
  const from = planetAt(ask, 0);
  return stretch(from, plus([0, 0, 0], unit(from), ask.radiusM), 0, 2 * PIECES);
}
export function placeOnWay(way: readonly WayPoint[], timeS: number): V3 {
  const next = way.findIndex(p => p.timeS >= timeS), b = way[next < 0 ? way.length - 1 : next]!, a = way[Math.max(0, next - 1)] ?? b;
  return plus(a.atM, plus(b.atM, a.atM, -1), b.timeS > a.timeS ? clampRange((timeS - a.timeS) / (b.timeS - a.timeS), 0, 1) : 0);
}

export interface Feels { readonly starFlux: V3; readonly carbonFlux: V3; readonly fullness: number; readonly heightM: number }
// source: design, "Born in Fire" 7, and STAR-LIFE.md part 3: no sense and no plan, only which side is warmer. A hungry core pushes toward the star's light; a full one away from it, until past the glare the bands of carbon dioxide tell
export function pushDirection({ starFlux, carbonFlux, fullness, heightM }: Feels, luminosityW: number, dividesAt = 1): V3 | undefined {
  const light = long(starFlux), carbon = long(carbonFlux);
  if (fullness < dividesAt) return light > 0 ? unit(starFlux) : undefined;
  if (carbon > 0 && heightM >= turnHeightM(luminosityW) * (1 - 1e-9)) return unit(carbonFlux);
  return light > 0 ? unit([-starFlux[0], -starFlux[1], -starFlux[2]]) : undefined;
}
export const CARBON_BANDS_UM = [PHYSICS.co2BandShortUm, PHYSICS.co2BandLongUm] as const;
