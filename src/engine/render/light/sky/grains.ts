import { Table } from '../../../../core/memory/table';
import { projectedSizes, type GrainField } from '../../../../makers/land/weather/sky/crest';
import { phaseAnglesRad } from './bands';
import { dropPhase } from './drops';
import source from './grains.wgsl?raw';

export interface GrainSheet {
  readonly grains: GrainField;
  readonly baseM: number;
  readonly topM: number;
  readonly iceShare: number;
  readonly extinctionPerKm: number;
}

export function grainPhaseTable(radiusUm: number, spread: number, refractiveIndex: number, samples = 64) {
  return dropPhase({ ...projectedSizes(radiusUm, spread), samples, refractiveIndex }, 0);
}

const wave = new Table('GRAIN_WAVE', {
  span: ['bottomKm', 'topKm', 'iceShare', 'gridFirst'],
  grid: ['eastPerKm', 'northPerKm', 'width', 'height'],
  optics: ['phaseFirst', 'inverseStepUm', 'minSpread', 'inverseSpreadRange'],
} as const);
const sample = new Table('GRAIN_SAMPLE', {
  layer: ['baseKm', 'depthKm', 'extinctionPerKm', 'radiusUm'],
  sizes: ['spread'],
} as const);

const radii = 24;
export const grainCode = [wave.wgsl(), sample.wgsl(), 'const GRAIN_RADII: u32 = ' + radii + 'u;', source].join('\n');

export function packGrains(sheets: readonly GrainSheet[]): Float32Array {
  let first = sheets.length * wave.rows;
  const phaseRows = radii * 2 * phaseAnglesRad.length;
  const rows = sheets.reduce((n, { grains }) => n + grains.samples.length * sample.rows + phaseRows, first);
  const out = new Float32Array(rows * 4);
  for (const [i, sheet] of sheets.entries()) {
    const { crest, stepM, width, samples } = sheet.grains;
    const { eastMS, northMS, gas } = crest;
    const factor = 1000 / (stepM * Math.hypot(eastMS, northMS));
    const gridFirst = first;
    let maxUm = 0, minSpread = Infinity, maxSpread = 0;
    for (const grain of samples) {
      const { baseM, topM, extinctionPerKm, radiusUm, spread } = grain;
      if (extinctionPerKm > 0) {
        sample.write({ layer: { baseKm: baseM / 1000, depthKm: (topM - baseM) / 1000, extinctionPerKm, radiusUm },
          sizes: { spread } }, out, first);
        maxUm = Math.max(maxUm, radiusUm);
        minSpread = Math.min(minSpread, spread);
        maxSpread = Math.max(maxSpread, spread);
      }
      first += sample.rows;
    }
    const stepUm = maxUm / radii;
    const inverseSpreadRange = maxSpread > minSpread ? 1 / (maxSpread - minSpread) : 0;
    wave.write({
      span: { bottomKm: sheet.baseM / 1000, topKm: sheet.topM / 1000, iceShare: sheet.iceShare, gridFirst },
      grid: { eastPerKm: eastMS * factor, northPerKm: northMS * factor, width, height: samples.length / width },
      optics: { phaseFirst: first, inverseStepUm: 1 / stepUm, minSpread, inverseSpreadRange },
    }, out, i * wave.rows);
    for (let j = 1; j <= radii; j++) {
      for (const spread of [minSpread, maxSpread]) {
        const phase = grainPhaseTable(stepUm * j, spread, gas.refractiveIndex);
        out.set(phase.subarray(4), 4 * first);
        first += phaseAnglesRad.length;
      }
    }
  }
  return out;
}

export function grainConfig(config: Float32Array, sheets: readonly GrainSheet[]): Float32Array {
  if (!sheets.length) return config;
  const table = packGrains(sheets);
  const data = new Float32Array(config.length + table.length);
  data.set(config);
  data[config.length - 1] = sheets.length;
  data.set(table, config.length);
  return data;
}
