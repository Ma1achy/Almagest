import { strands, type ArcAsk } from './arc';
import { type Strand } from '../growth/strand';
import { crossingFlight, PHYSICS, SOLAR } from '../constants';
import { CRUISE_PUSH_MPS2 } from './index';
import { sqrtExact } from '../random';
import { KEPT_ARC_FIELD, type Vec3 } from '../growth/surface-noise';

export interface Flown { readonly atM: readonly Vec3[]; readonly alongM: Float64Array; readonly timeS: Float64Array; readonly speedMps: Float64Array; readonly lengthM: number; readonly durationS: number }

const apart = (a: Vec3, b: Vec3): number => sqrtExact((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
// source: free: a bend is taken over this far on either side, in star radii and as a share of the way to the nearer end, so that the joints of a drawn line are no corners
const NEAR_RADII = 0.1, SHARE = 0.03;

function bendsPerM(at: readonly Vec3[], along: Float64Array, starRadiusM: number): Float64Array {
  const whole = along[along.length - 1]!, bends = new Float64Array(at.length);
  for (let i = 1, back = 0, on = 1; i < at.length - 1; i++) {
    const reach = NEAR_RADII * starRadiusM + SHARE * Math.min(along[i]!, whole - along[i]!);
    while (back + 1 < i && along[i]! - along[back + 1]! >= reach) back++;
    while (on < at.length - 1 && (on <= i || along[on]! - along[i]! < reach)) on++;
    const a = apart(at[back]!, at[i]!), b = apart(at[i]!, at[on]!), c = apart(at[back]!, at[on]!), half = (a + b + c) / 2;
    // source: Menger's curvature, four times the triangle's area over the product of its sides
    bends[i] = 4 * sqrtExact(Math.max(0, half * (half - a) * (half - b) * (half - c))) / Math.max(a * b * c, 1e-300);
  }
  return bends;
}

export function flownAlong(strandRadii: readonly Vec3[], starRadiusM: number, pushMps2 = CRUISE_PUSH_MPS2): Flown {
  const atM = strandRadii.map(([x, y, z]): Vec3 => [x * starRadiusM, y * starRadiusM, z * starRadiusM]), n = atM.length, along = new Float64Array(n);
  for (let i = 1; i < n; i++) along[i] = along[i - 1]! + apart(atM[i]!, atM[i - 1]!);
  const bends = bendsPerM(atM, along, starRadiusM), squares = Float64Array.from(bends, b => pushMps2 / Math.max(b, 1e-300));
  const gain = (square: number, i: number, stepM: number) => square + 2 * stepM * sqrtExact(Math.max(0, pushMps2 ** 2 - (square * bends[i]!) ** 2));
  squares[0] = squares[n - 1] = 0;
  for (let i = 1; i < n; i++) squares[i] = Math.min(squares[i]!, gain(squares[i - 1]!, i - 1, along[i]! - along[i - 1]!));
  for (let i = n - 2; i >= 0; i--) squares[i] = Math.min(squares[i]!, gain(squares[i + 1]!, i + 1, along[i + 1]! - along[i]!));
  const speedMps = squares.map(sqrtExact), timeS = new Float64Array(n);
  for (let i = 1; i < n; i++) timeS[i] = timeS[i - 1]! + 2 * (along[i]! - along[i - 1]!) / Math.max(speedMps[i]! + speedMps[i - 1]!, 1e-300);
  return { atM, alongM: along, timeS, speedMps, lengthM: along[n - 1]!, durationS: timeS[n - 1]! };
}

export interface OnTheWay { readonly atM: Vec3; readonly alongShare: number; readonly speedMps: number }
export function placeAt({ atM, alongM, timeS, speedMps, lengthM }: Flown, elapsedS: number): OnTheWay {
  let low = 0, high = timeS.length - 1;
  while (high - low > 1) { const middle = (low + high) >> 1; if (timeS[middle]! <= elapsedS) low = middle; else high = middle; }
  const spanS = timeS[high]! - timeS[low]!, t = Math.min(spanS, Math.max(0, elapsedS - timeS[low]!)), v = speedMps[low]!, faster = (speedMps[high]! - v) / Math.max(spanS, 1e-300);
  const wholeM = (v + speedMps[high]!) / 2 * spanS, share = wholeM > 0 ? (v * t + faster * t * t / 2) / wholeM : 0, a = atM[low]!, b = atM[high]!;
  return { atM: [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share], alongShare: (alongM[low]! + (alongM[high]! - alongM[low]!) * share) / lengthM, speedMps: v + faster * t };
}

export const straightFlightS = (orbitM: number): number => crossingFlight(orbitM, CRUISE_PUSH_MPS2).durationS;
export type ArcPlace = Pick<ArcAsk, 'radiusM' | 'seed' | 'strands' | 'planet' | 'au' | 'planetM' | 'yearDays' | 'field'>;
// source: cloud/star-life, arc.ts: its strands are bent by the planet's own motion over the straight flight, which is what `flight` means to them
export const approvedArc = (place: ArcPlace, out: number, back: number, powerOut: number, powerBack: number): ArcAsk => ({ ...place, out, back, powerOut, powerBack, flight: straightFlightS(place.au * PHYSICS.astronomicalUnitM) });

const meanS = (of: readonly Strand[], starRadiusM: number): number => of.reduce((sum, s) => sum + s.share * flownAlong(s.W, starRadiusM).durationS, 0);
export interface Longer { readonly out: number; readonly back: number }
let longer: Longer | undefined;
// source: measured on the approved strands between the Sun and Venus: how much longer they take than the straight way; taken alike for other orbits, where it moves a round by a thousandth
export function longerThanStraight(): Longer {
  if (longer) return longer;
  const venusM = 0.723 * PHYSICS.astronomicalUnitM, ask = approvedArc({ field: KEPT_ARC_FIELD, radiusM: SOLAR.radiusM, seed: 5, strands: 48, planet: 0, au: 0.723, planetM: 6.052e6, yearDays: 224.7 }, 1, 1, 1, 1), straightS = straightFlightS(venusM);
  return longer = { out: meanS(strands(ask, true), ask.radiusM) / straightS, back: meanS(strands(ask, false), ask.radiusM) / straightS };
}
