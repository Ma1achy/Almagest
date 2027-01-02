import { picturePath } from '../../../helpers/picture-path';
import { phaseChart } from './phase-chart';
import { expect, it } from 'vitest';
import { drawNative } from '../../../helpers/native';
import { dropPhase } from '../../../../../src/engine/render/light/sky/drops';
import { phaseAnglesRad } from '../../../../../src/engine/render/light/sky/bands';
import { grainCode, grainPhaseTable, packGrains } from '../../../../../src/engine/render/light/sky/grains';
import coordinate from '../../../../../src/engine/render/light/sky/phase-angle.wgsl?raw';
import config from '../../../../../src/engine/render/volume/clouds/config.wgsl?raw';
import bindings from '../../../../../src/engine/render/volume/clouds/bindings.wgsl?raw';
import tables from '../../../../../src/engine/render/volume/air/tables.wgsl?raw';
import lattice from '../../../../../src/core/random/lattice.wgsl?raw';

const shader = [lattice, bindings.replace(/@binding\((\d+)\)/g, (_, n) => '@binding(' + (Number(n) - 9) + ')'),
  config, tables.match(/^const AIR_(?:PI|NT):.*$/gm)!.join('\n'), coordinate, grainCode,
  `@group(0) @binding(5) var<storage, read> angles: array<f32>;
  @group(0) @binding(6) var<storage, read_write> values: array<vec4f>;
  @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
    let row = 1u + id.y * (AIR_NT + 1u);
    let grain = GrainPoint(row, row, 0.0, 1.0, 0.0, 0.0);
    values[id.x + id.y * 1024u] = grainDisc(grain, angles[id.x], angles[1024u]);
  }`].join('\n');

it('conserves scattering over solid angle and resolves a narrow grain corona for finite lamps', () => {
  const rows = [2, 5, 10].flatMap(radiusUm => [0.05, 0.15, 0.3].map(spread =>
    grainPhaseTable(radiusUm, spread, 1.31)));
  const data = new Float32Array(rows.length * rows[0]!.length);
  rows.forEach((row, i) => data.set(row, i * row.length));
  const cosines = phaseAnglesRad.map(Math.cos);
  const read = (radiusRad: number, angles = cosines) => drawNative(shader, [data, ...Array.from({ length: 4 }, () => new Float32Array(4)),
    Float32Array.from([...angles, radiusRad]), new Float32Array(4 * cosines.length * rows.length)], [cosines.length, rows.length], 2);
  const point = read(0), disc = read(0.00465);
  for (const [row, reference] of rows.entries()) {
    for (let band = 0; band < 4; band++) {
      let integral = 0, error = 0;
      for (let j = 1; j < cosines.length; j++) {
        const i = 4 * (row * cosines.length + j) + band;
        const weight = (cosines[j - 1]! - cosines[j]!) / 4;
        integral += (disc[i - 4]! + disc[i]!) * weight;
        error += Math.abs(point[i]! - reference[4 * (j + 1) + band]!) * weight * 2;
      }
      expect(integral).toBeCloseTo(1, 2);
      expect(error).toBeLessThan(0.001);
    }
  }
  const file = picturePath('CHECK-angles.png');
  if (file) phaseChart(file, read(0.00465, cosines.map((_, i) => Math.cos(i * Math.PI / (9 * 1023)))));
  const peak = 6 * cosines.length * 4;
  expect(disc[peak]).toBeLessThan(point[peak]!);
  expect(point[peak]).toBeGreaterThan(point[peak + 3]!);
  expect(dropPhase({ radiusUm: 2, variance: 1e-6, samples: 32, refractiveIndex: 1.31 }, 0.00465).every(Number.isFinite)).toBe(true);
}, 30000);

it('resolves a finite crest with a continuous edge, a sharp base and a thinning top', async () => {
  const { growCrest } = await import('../../../../../src/makers/land/weather/sky/crest');
  const { iceSaturationVapourPressurePa, WATER_VAPOUR } = await import('../../../../../src/core/physics/matter/vapour');
  const { waveLayer } = await import('../../../../../src/makers/land/weather/sky/wave-ice');
  const { EARTH } = await import('./worlds');
  const source = growCrest(EARTH, {
    altitudeM: 20000, wavelengthM: 39000, liftM: 1150, eastMS: 28, northMS: 0, shearMS: 6,
    pressurePa: 5500, temperatureK: 193,
    gas: { densityKgM3: 917, refractiveIndex: 1.31, gasConstantJKgK: 461.5, moleFraction: 5e-6, nucleiPerM3: 5e6 },
  }, cold => iceSaturationVapourPressurePa(WATER_VAPOUR, cold))!;
  const grain = source.samples[16]!;
  const grains = { ...source, width: 5, stepM: 1000, samples: Array.from({ length: 25 }, () => grain) };
  const data = packGrains([{ ...waveLayer(grains, 'Nacreous', true, 1), grains }]);
  const probe = shader.slice(0, shader.indexOf('    let row =')) + `
    let offset = (f32(id.x) - 100.0) / 10.0;
    let z = angles[0] + (f32(id.y) - 0.5) * angles[1];
    let sample = grainPoint(0u, 0u, vec3f(offset, 0.0, 0.0), z, angles[1]);
    values[id.x + id.y * 201u] = vec4f(sample.extinctionPerKm, sample.radiusUm, 0.0, 0.0);
  }`;
  const read = drawNative(probe, [data, ...Array.from({ length: 4 }, () => new Float32Array(4)),
    new Float32Array([grain.baseM / 1000, (grain.topM - grain.baseM) / 32000]), new Float32Array(201 * 34 * 4)], [201, 34], 2);
  const at = (x: number, y: number) => read[4 * (201 * y + x)]!;
  expect(at(100, 0)).toBeLessThan(1e-4);
  expect(at(100, 1)).toBeGreaterThan(at(100, 32) * 20);
  expect(at(100, 33)).toBeLessThan(1e-4);
  expect(at(200, 1)).toBe(0);
  expect(at(125, 1)).toBeCloseTo(at(100, 1) / 2, 4);
  expect(at(124, 1)).toBeGreaterThan(at(125, 1));
  expect(at(126, 1)).toBeLessThan(at(125, 1));
  let mean = 0;
  for (let y = 1; y <= 32; y++) mean += at(100, y) / 32;
  expect(mean).toBeCloseTo(grain.extinctionPerKm / 2, 4);
}, 120000);
