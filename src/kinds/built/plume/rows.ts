import type { Vector3 } from '../../../core/math/vec';
import { mean3, type Bands } from '../../../core/physics/light/emission/bands';
import { radiance } from '../../../core/physics/light/planck';
import { glowOf } from '../../../makers/built/made/bright';
import type { Plume } from '../../../makers/built/made/plumes/plume';
import { sunIn } from '../../../makers/built/made/sunlight';

const LIGHTS = [8, 9] as const, SUNS = 10, SUNS_HELD = 2, MOUTHS = SUNS + 2 * SUNS_HELD;
// source: OURS, warmths of gas in a plume, 64 steps of 6 % between them
const COLD_K = 150, HOT_K = 8000, WARMTHS = 64;
// source: rust/src/craft/engines/jet.rs, a standing shock shines at 4200 K, and sunlight is 133 klm/m2 in the maker's light
const SHOCK_K = 4200, SUN_KLM_M2 = 133;
export const PLUME_CONSTANTS = [`const PLUME_SUNS_ROW: u32 = ${SUNS}u;`, `const PLUME_MOUTHS_ROW: u32 = ${MOUTHS}u;`, `const PLUME_WARMTHS: u32 = ${WARMTHS}u;`,
  `const PLUME_COLD: f32 = ${COLD_K.toFixed(1)};`, `const PLUME_SPAN: f32 = ${Math.log(HOT_K / COLD_K)};`].join('\n');

export interface PlumeSun { readonly way: Vector3; readonly wm2: Vector3 }
export function plumeRows(plume: Plume, suns: readonly PlumeSun[], bands: Bands) {
  const held = suns.slice(0, SUNS_HELD), data = new Float32Array(4 * (MOUTHS + Math.ceil(plume.mouths.length / 2)));
  const row = (at: number, ...values: number[]) => data.set(values, 4 * at), um = mean3(bands, x => x), seen = um[1] < 0.8;
  row(0, ...plume.at, plume.mouthM);
  row(1, ...plume.dir, plume.allM);
  row(2, ...plume.x, plume.exitK);
  row(3, ...plume.y, plume.densityKgM3);
  row(4, plume.soot, plume.mach, plume.over, plume.pressurePa);
  row(5, plume.ranM, plume.longM, plume.openRad, plume.film);
  row(6, plume.on, plume.wideM, plume.fuel, plume.mouths.length);
  row(7, ...um, plume.seed);
  row(8, ...sunIn(bands).map(x => x / SUN_KLM_M2), held.length);
  row(9, ...seen ? glowOf(1, SHOCK_K, bands) : [0, 0, 0]);
  held.forEach(({ way, wm2 }, i) => { row(SUNS + 2 * i, ...way); row(SUNS + 2 * i + 1, ...wm2); });
  plume.mouths.forEach(([u = 0, w = 0], i) => data.set([u, w], 4 * MOUTHS + 2 * i));
  return { data, points: [], light: [...LIGHTS, ...held.map((_, i) => SUNS + 2 * i + 1)] };
}

const tables = new WeakMap<Bands, Float32Array>();
export function warmthRows(bands: Bands): Float32Array {
  const known = tables.get(bands);
  if (known) return known;
  const rows = new Float32Array(4 * WARMTHS);
  for (let i = 0; i < WARMTHS; i++) {
    const kelvin = COLD_K * (HOT_K / COLD_K) ** (i / (WARMTHS - 1));
    rows.set(mean3(bands, um => radiance(kelvin, um, bands.z)).map(x => Math.log(Math.max(x, 1e-37))), 4 * i);
  }
  tables.set(bands, rows);
  return rows;
}
export const WARMTH_ROWS = WARMTHS;
