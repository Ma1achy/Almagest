import { COLUMNS, ROWS, type Soil } from '../../../../../engine/simulate/worlds/light/heat';
import { listOf } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { level, levelAt } from '../../../../../makers/land/planet-sites/living/globe';
import { wet, type Planet } from '../../../../../makers/land/planet-sites/living/record';

// source: makers/land/terrain-processes/history/world.ts (derive); K
export const swing = (p: Planet) => 140 / (1 + (p.pressure / p.gravity / 80) ** 0.55) * Math.min(3, (p.day / 86400) ** 0.25) * (wet(p) ? 1 : 1.3);
export function livingHeat(p: Planet, spin: number, soils: readonly Soil[]): Float32Array {
  const S = soils.length, names = listOf({ planet: p }), leaves = names.indexOf('leaves'), snow = names.indexOf('snow'), out = new Float32Array(ROWS * COLUMNS * S), dT = swing(p), later = 0.6 * Math.sign(spin || 1);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) for (let k = 0; k < S; k++) {
    const lat = (r / (ROWS - 1) - 0.5) * Math.PI, lon = 2 * Math.PI * c / (COLUMNS - 1);
    const soft = k === leaves ? 0.6 : soils[k]!.inertia > 1000 ? 0.6 : 1.15, T = p.still ? levelAt(p, [Math.cos(lat) * Math.cos(lon), 0, 0]) : level(p, Math.sin(lat)) + dT * soft * Math.cos(lat) * Math.cos(lon + later);
    out[(r * COLUMNS + c) * S + k] = k === snow ? Math.min(T, 273) : T;
  }
  return out;
}
