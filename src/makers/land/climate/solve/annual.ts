import { clamp } from '../../../../universe/systems/air/climate/math';
import { MIN_TEMPERATURE_K, MAX_TEMPERATURE_K, SOIL_CAPACITY_KGM2, type SolverState } from './state';

// source: annual snow carried after ice growth in runYears, kg/m².
export const CARRIED_SNOW_KGM2 = 300;

// source: Anderson 1965, one previous iterate. Minimize the squared norm of the annual residual in the area measure of the sphere.
export class AnnualStore {
  private readonly start: Float32Array;
  private readonly previous: Float32Array;
  private readonly residual: Float32Array;
  private hasYear = false;

  constructor(
    private readonly field: Float32Array,
    private readonly area: Float32Array,
    private readonly min: number,
    private readonly max: number,
    private readonly ice?: { sea: Float32Array; freezingK: number },
  ) {
    this.start = field.slice();
    this.previous = new Float32Array(field.length);
    this.residual = new Float32Array(field.length);
  }

  advance() {
    const { start, previous, residual, field, area } = this;
    let dot = 0, norm = 0;
    for (let i = 0; i < field.length; i++) {
      const change = field[i]! - start[i]!;
      const difference = residual[i]! - change;
      dot += area[i]! * change * difference;
      norm += area[i]! * difference * difference;
      residual[i] = change;
    }
    // source: bounded Anderson mixing, no more than one observed increment beyond the last two outputs.
    const weight = this.hasYear && norm > 0 ? clamp(dot / norm, -1, 1) : 0;
    for (let i = 0; i < field.length; i++) {
      const end = field[i]!;
      const proposed = clamp(end + weight * (end - previous[i]!), this.min, this.max);
      const ice = this.ice;
      const crosses = ice && ice.sea[i] && (end < ice.freezingK) !== (proposed < ice.freezingK);
      field[i] = crosses ? end : proposed;
      previous[i] = end;
    }
    start.set(field);
    this.hasYear = true;
  }
}

export function annualStores(st: SolverState, temperatureK: Float32Array, snowKgM2: Float32Array, soilKgM2: Float32Array, parch: Float32Array, freezingK: number) {
  const area = st.grid.area;
  const stores = [new AnnualStore(temperatureK, area, MIN_TEMPERATURE_K, MAX_TEMPERATURE_K, { sea: st.sea, freezingK })];
  if (st.record.hasWater) stores.push(
    new AnnualStore(snowKgM2, area, 0, CARRIED_SNOW_KGM2),
    new AnnualStore(soilKgM2, area, 0, SOIL_CAPACITY_KGM2),
    new AnnualStore(parch, area, 0, 1),
  );
  return stores;
}
