import { smoothstep01 as smooth } from '../../../core/math/smooth';
import { exp, pow } from '../../../core/math/det';
import { draw } from '../../../core/random/chain';
import type { FuelProfile } from '../fire/fuels';

export interface FireHour {
  readonly eastMS: number;
  readonly northMS: number;
  readonly airK: number;
  readonly relativeHumidity: number;
  readonly rainMmH: number;
  readonly poreShare: number;
  readonly snowCover: number;
}

export interface FireGround {
  readonly across: number;
  readonly cellM: number;
  readonly seed: number;
  readonly fuel: FuelProfile;
  readonly fuelKgM2: number;
}

export const HOUR_S = 3600;

// source: McArthur 1966 as given by Cheney and Sullivan 2008 (Grassfires), dead grass moisture % from air temperature C and relative humidity %; wet ground adds to it (PRIOR).
export const fuelMoisturePct = ({ airK, relativeHumidity, poreShare, rainMmH }: FireHour): number =>
  Math.max(2, 9.58 - 0.205 * (airK - 273.15) + 13.8 * relativeHumidity) + 25 * smooth(0.3, 1, poreShare) + 5 * Math.min(rainMmH, 4);

// source: Cheney, Gould and Catchpole 1998, Int. J. Wildland Fire 8, 1: head fire in natural pasture, km/h from the 10 m wind in km/h and the moisture of dead grass.
export function grassSpreadKmH(windKmH: number, moisturePct: number): number {
  const damp = moisturePct < 12 ? exp(-0.108 * moisturePct) : Math.max(0, windKmH <= 10 ? 0.684 - 0.0342 * moisturePct : 0.547 - 0.0228 * moisturePct);
  const run = windKmH <= 5 ? 0.054 + 0.269 * windKmH : 1.4 + 0.838 * pow(windKmH - 5, 0.844);
  return run * damp;
}

// source: PRIOR, a fire in wood runs at about a fifth of one in grass, and peat smoulders a few centimetres an hour.
const PACE: Readonly<Record<string, number>> = { 'Grass fire': 1, 'Wood fire': 0.2, 'Smouldering peat fire': 0.002 };

export function headSpreadMS(fuel: FuelProfile, hour: FireHour): number {
  if (hour.rainMmH >= fuel.rainQuenchMmH || hour.snowCover > 0.5 || hour.poreShare >= 0.98 && hour.rainMmH > 1) return 0;
  const pace = PACE[fuel.label] ?? 1;
  return pace * grassSpreadKmH(Math.hypot(hour.eastMS, hour.northMS) * 3.6, fuelMoisturePct(hour)) / 3.6;
}

// source: Anderson 1983, USDA INT-305: length over breadth of a wind driven fire from the wind in m/s; the ellipse's back and flanks follow from it.
export function eccentricity(windMS: number): number {
  const lengthByBreadth = Math.min(8, Math.max(1, 0.936 * exp(0.2566 * windMS) + 0.461 * exp(-0.1548 * windMS) - 0.397));
  return Math.sqrt(lengthByBreadth * lengthByBreadth - 1) / lengthByBreadth;
}

export interface Burn {
  readonly arrivalS: Float64Array;
  readonly residenceS: number;
  readonly endS: number;
  readonly burntM2: number;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]] as const;

export const residenceS = (fuel: FuelProfile, fuelKgM2: number): number =>
  fuelKgM2 * fuel.heatOfCombustionJKg / fuel.referenceHeatReleaseWm2;

export function spreadFire(ground: FireGround, hourAt: (hour: number) => FireHour, from: number, mostHours: number): Burn {
  const { across: n, cellM, fuel, seed } = ground;
  const arrivalS = new Float64Array(n * n).fill(NaN);
  const reached = new Float32Array(n * n), gain = new Float32Array(n * n);
  const fuels = Float32Array.from({ length: n * n }, (_, i) => ground.fuelKgM2 * (0.3 + 1.4 * draw(seed, 'happenings.place', i)));
  const lasts = residenceS(fuel, ground.fuelKgM2);
  const open = (c: number) => NEIGHBOURS.some(([dx, dy]) => {
    const a = c % n + dx, b = (c - c % n) / n + dy;
    return a >= 0 && b >= 0 && a < n && b < n && Number.isNaN(arrivalS[b * n + a]!) && fuels[b * n + a]! > 0.05;
  });
  arrivalS[from] = 0;
  let front = [from], now = 0, endS = 0, burnt = 1;
  for (let hour = 0; hour < mostHours && front.length; hour++) {
    const at = hourAt(hour), head = headSpreadMS(fuel, at), wind = Math.hypot(at.eastMS, at.northMS), e = eccentricity(wind);
    if (head <= 0) break;
    const step = Math.max(10, Math.min(HOUR_S, 0.8 * cellM / head));
    for (let t = 0; t < HOUR_S && front.length; t += step) {
      const dt = Math.min(step, HOUR_S - t), next: number[] = [];
      for (const c of front) {
        const x = c % n, y = (c - x) / n;
        for (const [dx, dy] of NEIGHBOURS) {
          const a = x + dx, b = y + dy;
          if (a < 0 || b < 0 || a >= n || b >= n) continue;
          const q = b * n + a;
          if (!Number.isNaN(arrivalS[q]!) || fuels[q]! <= 0.05) continue;
          const length = Math.hypot(dx, dy), along = wind > 0 ? (dx * at.eastMS + dy * at.northMS) / (length * wind) : 0;
          if (gain[q] === 0) next.push(q);
          gain[q] = Math.max(gain[q]!, head * (1 - e) / (1 - e * along) * dt / (length * cellM));
        }
      }
      now += dt;
      const lit: number[] = [];
      for (const q of next) {
        reached[q] = reached[q]! + gain[q]!;
        gain[q] = 0;
        if (reached[q]! >= 1) { arrivalS[q] = now; lit.push(q); burnt++; }
      }
      front = front.concat(lit).filter(open);
      endS = now;
    }
  }
  return { arrivalS, residenceS: lasts, endS: endS + lasts, burntM2: burnt * cellM * cellM };
}

export type CellState = 'unburnt' | 'flaming' | 'ash' | 'regrowing' | 'grown';

// source: PRIOR from post-fire surveys: grass stands again in about a year, a wood in some thirty.
const REGROWS_S: Readonly<Record<string, number>> = { 'Grass fire': 0.6 * 365.25 * 86400, 'Wood fire': 25 * 365.25 * 86400, 'Smouldering peat fire': 200 * 365.25 * 86400 };
const GREEN_AFTER_S = 14 * 86400;

export function regrowthShare(fuel: FuelProfile, sinceS: number): number {
  return sinceS <= GREEN_AFTER_S ? 0 : 1 - exp(-(sinceS - GREEN_AFTER_S) / (REGROWS_S[fuel.label] ?? REGROWS_S['Grass fire']!));
}

export function cellStateAt(burn: Burn, fuel: FuelProfile, cell: number, atS: number): CellState {
  const arrived = burn.arrivalS[cell]!;
  if (Number.isNaN(arrived) || atS < arrived) return 'unburnt';
  if (atS < arrived + burn.residenceS && atS <= burn.endS) return 'flaming';
  const share = regrowthShare(fuel, atS - arrived - burn.residenceS);
  return share <= 0.05 ? 'ash' : share < 0.95 ? 'regrowing' : 'grown';
}
