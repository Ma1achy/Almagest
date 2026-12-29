/** The old weather (src/weather) on a living planet: which worlds have it, in which bands, and the colours of its sea. */
import type { Bands } from '../frame';
import type { V3 } from '../light';
import { BANDS_UM, bandShares } from '../../../weather/march/sky';
import type { Files } from '../../../weather/layer';
import { EYE_BANDS, EYE_WAVELENGTHS_UM, NATIVE_CURVES } from '../../physics/cones';

export type OldWorld = 'first-earth';
/** The light tables of its air (export_air.py) and its climate as it is shipped (core.ts packState). */
const get = (u: URL) => async () => { const r = await fetch(u); if (!r.ok) throw new Error(`A file of the old weather did not come: ${r.status}`); return r.arrayBuffer(); };
export const FILES: Record<OldWorld, Files> = { 'first-earth': { air: get(new URL('../../../weather/worlds/first-earth-air.bin', import.meta.url)), state: get(new URL('../../../weather/worlds/first-earth-state.bin', import.meta.url)), light: [get(new URL('../../../weather/worlds/whole-earth-air.bin', import.meta.url)), get(new URL('../../../weather/worlds/whole-drops.bin', import.meta.url)), get(new URL('../../../weather/worlds/whole-earth-light.bin', import.meta.url))] } };
export const TOP_KM = 19;
/** The table of its air knows the light the eye sees, and no more. */
export const seenBy = (b: Bands) => b.channels.every(c => c.length > 0 && c.every(([um]) => { const x = um / (1 + b.z); return x > 0.37 && x < 0.73; }));
/**
 * Share of each of its ten bands in the picture's channels. A cone of the eye has its whole curve, by the light of the star (K): the screen's red is what the long cones have over the
 * middle ones, and at their two centres alone the red of an evening is lost. Other bands stand for their wavelengths.
 */
export const sharesOf = (b: Bands, kelvin = 5772): number[][] => listOf(b, kelvin).map(c => bandShares(c, b.z));
const listOf = (b: Bands, kelvin: number) => b.channels.map((c, i) => c.length === 1 && c[0]![0] === EYE_WAVELENGTHS_UM[i] ? coneOf(i, kelvin) : c);
/** The same of the 31 bands, 0.40 to 0.70 um, that the old sea's water is lit in (sea-maker/core/water). */
export const waterShares = (b: Bands, kelvin = 5772): number[][] => listOf(b, kelvin).map(c => {
  const o = new Array<number>(31).fill(0), all = c.reduce((s, [, w]) => s + w, 0);
  for (const [um, w] of c) { const x = Math.min(Math.max((um / (1 + b.z) - 0.4) / 0.01, 0), 30), i = Math.min(Math.floor(x), 29); o[i]! += w / all * (1 - x + i); o[i + 1]! += w / all * (x - i); }
  return o;
});
function coneOf(i: number, kelvin: number): [number, number][] {
  const { um, t } = NATIVE_CURVES[EYE_BANDS[i]!]!;
  return um.slice(1).map((u, k) => { const m = 0.5 * (u + um[k]!); return [m, 0.5 * (t[k + 1]! + t[k]!) * Math.log(u / um[k]!) / (m ** 3 * Math.expm1(14387.769 / (m * kelvin)))]; });
}
/** Numbers at 0.4, 0.5, 0.6 and 0.7 um with straight lines between, as render.rs reads them (`lerp`). */
const at = (x: readonly [number, number, number, number], l: number) => { const i = l < 0.5 ? 0 : l < 0.6 ? 1 : 2; return x[i]! + (x[i + 1]! - x[i]!) * Math.min(Math.max((l - [0.4, 0.5, 0.6, 0.7][i]!) / 0.1, -0.2), 1); };
/** Deep water, shallow water over pale ground, and sea ice (render.rs `ground`). */
export const oldSea = (b: Bands, kelvin?: number): V3[] => { const shares = sharesOf(b, kelvin); return ([[0.050, 0.022, 0.0025, 0.0004], [0.10, 0.20, 0.10, 0.03], [0.62, 0.66, 0.60, 0.50]] as const).map(x => shares.map(s => s.reduce((t, w, l) => t + w * at(x, BANDS_UM[l]!), 0)) as unknown as V3); };
