import { frequencyWeight } from '../../../../../core/physics/light/planck';
import { fetchBytes } from '../../../../../core/loading/held-file';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { BANDS_UM, bandShares, type Files } from '../../../../../engine/render/worlds/weather-files';
import { EYE_BANDS, EYE_WAVELENGTHS_UM, NATIVE_CURVES } from '../../../../../core/physics/light/filters/cones';

export type OldWorld = 'first-earth';
// source: export_air.py, core.ts (packState)
const get = (url: URL) => () => fetchBytes('old weather ' + url.pathname.split('/').pop(), url);
export const FILES: Record<OldWorld, Files> = { 'first-earth': { air: get(new URL('../../../weather/worlds/earth-air.bin', import.meta.url)), state: get(new URL('../../../weather/worlds/earth-state.bin', import.meta.url)) } };
export const TOP_KM = 19;
export const seenBy = (b: Bands) => b.channels.every(c => c.length > 0 && c.every(([um]) => { const x = um / (1 + b.z); return x > 0.37 && x < 0.73; }));
export const sharesOf = (b: Bands, kelvin = 5772): number[][] => listOf(b, kelvin).map(c => bandShares(c, b.z));
const listOf = (b: Bands, kelvin: number) => b.channels.map((c, i) => c.length === 1 && c[0]![0] === EYE_WAVELENGTHS_UM[i] ? coneOf(i, kelvin) : c);
// source: sea-maker/core/water (31 bands, 0.40-0.70 um)
export const waterShares = (b: Bands, kelvin = 5772): number[][] => listOf(b, kelvin).map(c => {
  const o = new Array<number>(31).fill(0), all = c.reduce((s, [, w]) => s + w, 0);
  for (const [um, w] of c) { const x = Math.min(Math.max((um / (1 + b.z) - 0.4) / 0.01, 0), 30), i = Math.min(Math.floor(x), 29); o[i]! += w / all * (1 - x + i); o[i + 1]! += w / all * (x - i); }
  return o;
});
function coneOf(i: number, kelvin: number): [number, number][] {
  const { um, t } = NATIVE_CURVES[EYE_BANDS[i]!]!;
  return um.slice(1).map((u, k) => { const m = 0.5 * (u + um[k]!); return [m, 0.5 * (t[k + 1]! + t[k]!) * Math.log(u / um[k]!) * frequencyWeight(m, kelvin)]; });
}
// source: cloud/planet-clouds-4 render.rs (lerp)
const at = (x: readonly [number, number, number, number], l: number) => { const i = l < 0.5 ? 0 : l < 0.6 ? 1 : 2; return x[i]! + (x[i + 1]! - x[i]!) * Math.min(Math.max((l - [0.4, 0.5, 0.6, 0.7][i]!) / 0.1, -0.2), 1); };
export const oldSea = (b: Bands, kelvin?: number): Vector3[] => {
  const shares = sharesOf(b, kelvin);
  return ([[0.050, 0.022, 0.0025, 0.0004], [0.10, 0.20, 0.10, 0.03], [0.62, 0.66, 0.60, 0.50]] as const).map(x => {
    const c = shares.map(s => s.reduce((t, w, l) => t + w * at(x, BANDS_UM[l]!), 0));
    return [c[0]!, c[1]!, c[2]!];
  });
};
