import { expect, it } from 'vitest';
import { exitanceWm2 } from '../../../../../src/core/physics/light/stellar';
import { particleEvaluate } from '../../../../../src/engine/simulate/particles/law.twin';
import { packSourceConfigInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS } from '../../../../../src/engine/simulate/particles/pack';
import { particleThermalBands } from '../../../../../src/engine/simulate/particles/spectrum';
import { makeSource } from './source';

it('emits below the old cutoff and partitions the grey thermal power into Planck bands', () => {
  const spark = makeSource('sparks', { originM: [0, 0, 15] });
  const source = {
    ...spark,
    parts: { ...spark.parts, optical: { ...spark.parts.optical, initialTemperatureK: 500 } },
  };
  const cfg = new Array<number>(SOURCE_CFG_FLOATS);
  const words = new Array<number>(SOURCE_HEADER_WORDS);
  packSourceConfigInto(source, cfg, 0, words, 0);
  const sample = particleEvaluate(cfg, words, 0, 0, 0.2, 0, 0.125, 0.125, 0);
  expect(sample[0]).toBe(1);
  const temperature = sample[12]!;
  const expectedW = Math.PI * sample[9]! ** 2 * exitanceWm2(temperature, 0.88);
  const emittedW = sample[11]!;
  expect(emittedW / expectedW).toBeCloseTo(1, 6);
  const bands = particleThermalBands(temperature, emittedW);
  expect(bands.reduce((sum, band) => sum + band.watts, 0) / emittedW).toBeCloseTo(1, 5);
  expect(bands.find(band => band.band === 'mid-ir')!.watts).toBeGreaterThan(emittedW / 2);
});
