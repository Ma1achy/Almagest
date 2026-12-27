import { type World, YEAR, airColumn, airDensity, stands } from './world.ts';
import * as L from './laws.ts';
export interface Spot {   z: number; slope: number; gx: number; gy: number;   hollow: number;   rise: number;
    /** ground that drains through a metre of width here, m2/m; and distance the load has come, km */ area: number; km: number;   /** 0..1 water gathers and does not leave */ sink: number;   /** loose sand that the wind brings, 0..1 */ sand: number;   /** 0..1 struck by waves */ surf: number;   /** water that comes up here, K; 0 none */ vent: number;   off: number;
    dT?: number; wet?: number;   /** star's height factor 0..1 */ sun?: number;   /** loose pieces that already lie here from the walls above, m */ scree?: number;   /** depth in a lava body below the face that cooled, m */ deep?: number;   wx: number; wy: number }
export const SPOT: Spot = { z: 0, slope: 0.05, gx: 0.05, gy: 0, hollow: 0, rise: 0, area: 30, km: 0.1, sink: 0, sand: 0, surf: 0, vent: 0, off: 0, wx: 1, wy: 0 };
export interface Cond {   /** K */ T: number; dT: number; yT: number;   rain: number; runoff: number; evap: number;   moist: number;   damp: number;   liquid: boolean;
  frost: number; crossings: number;   iced: boolean; rho: number;   u: number; ut: number; drive: number; blow: number;   /** kg/m/s */ flux: number; easy: number; column: number;
    /** discharge per width m2/s in a flood, depth m, largest grain moved m, grain that floats m */ q: number; depth: number; moves: number; floats: number }
export function conditions(w: World, s: Spot, rhoS = 2650): Cond {
  const lapse = w.p > 100 ? w.g / 1005 * 0.66 * (w.mu > 0.035 ? 1.2 : 1) : 0, T = w.T + (s.dT ?? 0) - lapse * s.z, thin = w.p > 0 ? Math.exp(-Math.max(s.z, 0) * w.mu * w.g / (8.314 * T)) : 0, rho = airDensity(w, T) * thin, liquid = stands(w, T + Math.max(w.yT, w.dT));
  // source: ESTIMATE, Clausius-Clapeyron / Thornthwaite (m/yr)
  const rain = w.liquid ? w.rain * (s.wet ?? 1) : 0, take = w.liquid ? Math.min(6, 1.0 * Math.exp(w.liquid.Lv * w.liquid.M / 8.314 * (1 / (w.liquid.freeze + 15) - 1 / T)) * Math.max(0.15, w.sun * (s.sun ?? 1)) * (rho > 0.05 ? 1 : 0.2)) : 0, moist = take > 0 ? rain / take : 0, evap = Math.min(take, rain + 3 * s.sink * take), runoff = Math.max(0, rain - 0.8 * take * (1 - Math.exp(-moist)));
  const damp = rain > 0 ? L.clamp(0.12 + 0.8 * moist + s.sink * 0.8 + Math.max(0, s.hollow) * 0.8, 0, 1) * (w.liquid ? 1 : 0) : 0, frost = w.liquid && w.p > 50 ? L.frostWindow(T, w.dT, w.yT, w.liquid) * damp : 0, cross = w.liquid ? L.crossings(T, w.dT, w.yT, w.liquid, w.day, w.year) : 0;
  const has = w.p > 1, easy = has ? L.easyGrain(rhoS, rho, w.g) : 0, u = has ? w.gust * L.clamp(1 - 1.2 * s.hollow + 0.25 * Math.min(1, Math.max(0, -(s.gx * s.wx + s.gy * s.wy) * -1)), 0.4, 1.4) : 0, ut = has ? L.windThreshold(easy, rhoS, rho, w.g) * Math.sqrt(0.5 + 0.5 * L.impactRatio(rhoS, rho)) : 1e9, drive = u / ut, blow = drive > 1 ? 0.01 * Math.min(4, drive * drive) : 0, flux = has ? L.sandFlux(u, ut, rho, w.g) : 0;
  const l = w.liquid, q = l ? runoff / YEAR * s.area * 400 : 0, depth = q > 0 ? L.flowDepth(q, s.slope, w.g) : 0, us = Math.sqrt(w.g * depth * s.slope), moves = l && depth > 0 ? L.moved(depth, s.slope, rhoS, l.rho) : 0, floats = l && us > 0 ? L.floats(us, rhoS, l.rho, l.visc, w.g) : 0;
  return { T, dT: w.dT, yT: w.yT, rain, runoff, evap, moist, damp, liquid, frost, crossings: cross, iced: !!w.liquid && T < w.liquid.freeze - 3 && (rain > 0 || w.wetPast > 0) && w.p > 50, rho, u, ut, drive, blow, flux, easy, column: airColumn(w), q, depth, moves, floats };
}
