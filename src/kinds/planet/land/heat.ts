import type { Heater } from '../../../core/light/heater';
/**
 * Temperature of level ground through the day, without air: sunlight taken up, heat sent out, and heat led into the ground and
 * back (one dimension, a day repeated until it settles). What a substance takes of a star's light and what it sends out both follow
 * from its one spectrum (Kirchhoff). Slopes and shadows are added where the ground is drawn.
 */
import { atOnce } from '../../../makers/galaxy/slices';
import type { Bands } from '../../../core/light/bands';
import { radiance } from '../../../core/light/planck';
import type { Sphere } from '../../../engine/worlds/scene';

export const STEFAN = 5.670374e-8;
/** Rows from pole to pole, columns round the planet from the first sun's meridian, both ends included. */
export const ROWS = 37, COLUMNS = 73;
/** Thermal inertia, J m-2 K-1 s-1/2: dust and sand with thin air between the grains, and solid rock (textbook values). */
export const LOOSE = 80, ROCK = 2000;
/** Of the Moon's soil (Hayne et al. 2017): what an airless sphere without a ground of its own is taken to have. */
export const REGOLITH = 55;
/** Ground of one kind: the share of each sun's heat it takes, and of a black body's heat it sends out at a temperature. */
export interface Soil { inertia: number; takes: readonly number[]; emits: (kelvin: number) => number; sends?: Float64Array }
const HOT = 3000;
/** Heat sent out, W m-2, at every kelvin: a table, for it is asked for millions of times. A soil may bring its own. */
export const sendsOf = (emits: Soil['emits']) => Float64Array.from({ length: HOT + 2 }, (_, k) => emits(Math.max(k, 5)) * STEFAN * k ** 4);

const LAYERS = 20, STEP = 0.2, TIMES = 360, DAYS = 24;
/** A temperature for every row, column and soil. `spin`: rad/s, positive when longitudes to the east come later to noon. */
export const groundHeat = (suns: readonly Heater[], spin: number, soils: readonly Soil[]): Float32Array => atOnce(groundHeatSteps(suns, spin, soils));
export function* groundHeatSteps(suns: readonly Heater[], spin: number, soils: readonly Soil[]): Generator<void, Float32Array> {
  const S = soils.length, out = new Float32Array(ROWS * COLUMNS * S), taken = new Float64Array(TIMES), T = new Float64Array(LAYERS), dt = 2 * Math.PI / TIMES;
  const sent = soils.map(s => s.sends ?? sendsOf(s.emits)), half = 0.5 * dt / STEP ** 2;
  for (let r = 0; r < ROWS; r++) for (const [kind, soil] of soils.entries()) {
    yield;
    const lat = (r / (ROWS - 1) - 0.5) * Math.PI, sin = Math.sin(lat), cos = Math.cos(lat), W = sent[kind]!;
    let mean = 0;
    for (let i = 0; i < TIMES; i++) {
      // The place's longitude from the first sun as the day goes on.
      const lon = i * dt * Math.sign(spin || 1);
      taken[i] = suns.reduce((a, s, k) => a + soil.takes[k]! * s.watts * Math.max(sin * s.sinLatitude + cos * Math.sqrt(Math.max(1 - s.sinLatitude ** 2, 0)) * Math.cos(lon - s.longitude), 0), 0);
      mean += taken[i]! / TIMES;
    }
    // Depth in units of the day's skin depth; `lead` is the heat led across one step of it a kelvin.
    const lead = soil.inertia * Math.sqrt(Math.abs(spin) / 2) / STEP;
    let top = 30;
    while (top < HOT && W[Math.round(top)]! < mean) top += 1;
    top *= 0.9;
    T.fill(top);
    for (let day = 0; day < DAYS; day++) for (let i = 0; i < TIMES; i++) {
      for (let n = 0; n < 4; n++) {
        const k = Math.min(Math.floor(top), HOT), rise = W[k + 1]! - W[k]!, f = W[k]! + rise * (top - k) + lead * (top - T[0]!) * 2 - taken[i]!;
        top = Math.min(Math.max(top - f / (rise + 2 * lead), 5), HOT);
      }
      // What a layer gives the one below is taken before either changes.
      let here = T[0]!, above = 2 * (top - here);
      for (let k = 0; k < LAYERS - 1; k++) { const below = T[k + 1]!; T[k] = here + half * (above + (below - here)); above = here - below; here = below; }
      T[LAYERS - 1] = here + half * above;
      if (day === DAYS - 1 && i % (TIMES / (COLUMNS - 1)) === 0) {
        const c = Math.round((spin < 0 ? TIMES - i : i) / (TIMES / (COLUMNS - 1))) % (COLUMNS - 1);
        out[(r * COLUMNS + c) * S + kind] = top;
        if (c === 0) out[(r * COLUMNS + COLUMNS - 1) * S + kind] = top;
      }
    }
  }
  return out;
}

// source: thermal response 4 e s T^3 + G sqrt(i w), neglecting the lag behind the sun
export function briskHeat(suns: readonly Heater[], spin: number, soil: Soil): Float32Array {
  const out = new Float32Array(ROWS * COLUMNS), taken = new Float64Array(COLUMNS), n = COLUMNS - 1;
  for (let r = 0; r < ROWS; r++) {
    const lat = (r / (ROWS - 1) - .5) * Math.PI, sin = Math.sin(lat), cos = Math.cos(lat);
    let mean = 0;
    for (let c = 0; c < COLUMNS; c++) {
      taken[c] = suns.reduce((a, s, k) => a + soil.takes[k]! * s.watts * Math.max(sin * s.sinLatitude + cos * Math.sqrt(Math.max(1 - s.sinLatitude ** 2, 0)) * Math.cos(2 * Math.PI * c / n - s.longitude), 0), 0);
      if (c < n) mean += taken[c]! / n;
    }
    const warm = Math.max(Math.sqrt(Math.sqrt(mean / (soil.emits(150) * STEFAN))), 5), e = soil.emits(warm) * STEFAN, back = 4 * e * warm ** 3, store = soil.inertia * Math.sqrt(Math.abs(spin) / 2), k = back / Math.hypot(back + store, store);
    for (let c = 0; c < COLUMNS; c++) out[r * COLUMNS + c] = Math.min(3000, Math.max(5, Math.sqrt(Math.sqrt(Math.max(mean + (taken[c]! - mean) * k, 0) / e))));
  }
  return out;
}
export interface Part { share: number; sent: (um: number) => number }
export function glowMap(heat: Float32Array, parts: readonly Part[], bands: Bands): Float32Array<ArrayBuffer> {
  const out = new Float32Array(ROWS * COLUMNS * 4), S = parts.length;
  for (let at = 0; at < ROWS * COLUMNS; at++) parts.forEach((p, k) => {
    if (p.share > 0) for (let c = 0; c < 3; c++) for (const [um, w] of bands.channels[c]!) out[4 * at + c]! += p.share * w * (1 - p.sent(um / (1 + bands.z))) * radiance(heat[at * S + k]!, um, bands.z);
  });
  return out;
}
export const greySoil = (s: Sphere, suns: readonly Sphere[]): Soil => ({ inertia: s.inertia ?? REGOLITH, takes: suns.map(() => 1 - s.albedo!), emits: () => 1 - s.albedo! });
