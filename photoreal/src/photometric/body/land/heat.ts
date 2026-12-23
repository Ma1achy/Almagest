/**
 * Temperature of level ground through the day, without air: sunlight taken up, heat sent out, and heat led into the ground and
 * back (one dimension, a day repeated until it settles). Slopes and shadows are added where the ground is drawn.
 */
export const STEFAN = 5.670374e-8;
/** Rows from pole to pole, columns round the planet from the first sun's meridian, both ends included. */
export const ROWS = 37, COLUMNS = 73;
/** Thermal inertia, J m-2 K-1 s-1/2: dust and sand without much air between the grains, and solid rock (textbook values). */
export const LOOSE = 80, ROCK = 2000;
/** A sun as the ground has it: sine of its latitude, its longitude from the first one's, W m-2 on a face turned to it. */
export interface Heater { sinLatitude: number; longitude: number; watts: number }

const LAYERS = 20, STEP = 0.2, TIMES = 360, DAYS = 24, EMITS = 0.95;
/** Two temperatures (loose, rock) for every row and column. `spin`: rad/s, positive when longitudes to the east come later to noon. */
export function groundHeat(suns: readonly Heater[], spin: number, sentBack: readonly [number, number]): Float32Array {
  const out = new Float32Array(ROWS * COLUMNS * 2), taken = new Float64Array(TIMES), T = new Float64Array(LAYERS), next = new Float64Array(LAYERS), dt = 2 * Math.PI / TIMES;
  for (let r = 0; r < ROWS; r++) for (const [kind, inertia] of [LOOSE, ROCK].entries()) {
    const lat = (r / (ROWS - 1) - 0.5) * Math.PI, sin = Math.sin(lat), cos = Math.cos(lat);
    let mean = 0;
    for (let i = 0; i < TIMES; i++) {
      // The place's longitude from the first sun as the day goes on.
      const lon = i * dt * Math.sign(spin || 1);
      taken[i] = 0;
      for (const s of suns) taken[i]! += (1 - sentBack[kind]!) * s.watts * Math.max(sin * s.sinLatitude + cos * Math.sqrt(Math.max(1 - s.sinLatitude ** 2, 0)) * Math.cos(lon - s.longitude), 0);
      mean += taken[i]! / TIMES;
    }
    // Depth in units of the day's skin depth; `lead` is the heat led across one step of it a kelvin.
    const lead = inertia * Math.sqrt(Math.abs(spin) / 2) / STEP;
    let top = Math.max((mean / (EMITS * STEFAN)) ** 0.25, 30) * 0.9;
    T.fill(top);
    for (let day = 0; day < DAYS; day++) for (let i = 0; i < TIMES; i++) {
      for (let n = 0; n < 4; n++) {
        const f = EMITS * STEFAN * top ** 4 + lead * (top - T[0]!) * 2 - taken[i]!;
        top = Math.max(top - f / (4 * EMITS * STEFAN * top ** 3 + 2 * lead), 5);
      }
      for (let k = 0; k < LAYERS; k++) next[k] = T[k]! + 0.5 * dt / STEP ** 2 * ((k ? T[k - 1]! - T[k]! : 2 * (top - T[0]!)) + (k < LAYERS - 1 ? T[k + 1]! - T[k]! : 0));
      T.set(next);
      if (day === DAYS - 1 && i % (TIMES / (COLUMNS - 1)) === 0) {
        const c = Math.round((spin < 0 ? TIMES - i : i) / (TIMES / (COLUMNS - 1))) % (COLUMNS - 1);
        out[(r * COLUMNS + c) * 2 + kind] = top;
        if (c === 0) out[(r * COLUMNS + COLUMNS - 1) * 2 + kind] = top;
      }
    }
  }
  return out;
}
