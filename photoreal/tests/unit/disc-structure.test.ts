import vtSampleSrc from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import { VT_WARM_CONTRAST } from '../../src/photometric/volume/sample-twin';
import { WARM_CONTRAST } from '../../src/photometric/physics/dust/gas-maps';
import { describe, expect, it } from 'vitest';
import shader from '../../src/shaders/photometric/gas-maps.wgsl?raw';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import {
  armScatter, discStructure, laneWidth, LOG_GAIN, patchGain, SHIFT_GAIN, STRUCTURE_LOCAL, STRUCTURE_PERIODS, structureAt, wanderWidth,
} from '../../src/photometric/physics/gas/disc-structure';

const mw = buildGalaxyStructureContext(findScenario('milky_way')!.params);
describe('kiloparsec structure of the gas disc', () => {
  it('has unit spread, and unit mean as a density', () => {
    const base = { ...discStructure(mw), sun: 0 }, n = 60;
    let a = 0, a2 = 0, b2 = 0, gain = 0, count = 0;
    // Many patterns: one disc holds only a few of the longest periods.
    for (let k = 0; k < 24; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (i / n - .5) * 60, y = (j / n - .5) * 60, r = Math.hypot(x, y);
      if (r < 6) continue;
      const q = structureAt({ ...base, offset: [40.3 * k, 23.7 * k] }, r, Math.atan2(y, x), 0);
      a += q.log; a2 += q.log ** 2; b2 += q.shift ** 2; gain += patchGain(.4, q.log, q.gate); count++;
    }
    expect(Math.abs(a / count)).toBeLessThan(.05);
    expect(Math.abs(Math.sqrt(a2 / count) - 1)).toBeLessThan(.06);
    expect(Math.abs(Math.sqrt(b2 / count) - 1)).toBeLessThan(.06);
    expect(Math.abs(gain / count - 1)).toBeLessThan(.05);
  });
  it('splits the measured scatter of an arm between wander and thickness', () => {
    for (const r of [4, 8.15, 14]) expect(Math.hypot(laneWidth(r), wanderWidth(r))).toBeCloseTo(armScatter(r), 9);
    expect(armScatter(8.15)).toBeCloseTo(.336, 9);
    expect(laneWidth(8.15)).toBeCloseTo(.095, 3);
  });
  it('leaves the measured neighbourhood of the Sun alone and drops octaves a reader cannot hold', () => {
    const s = discStructure(mw);
    expect(s.sun).toBe(1);
    expect(structureAt(s, 8.2, 0, 0).gate).toBeCloseTo(0, 9);
    expect(structureAt(s, 8.2, 3 * STRUCTURE_LOCAL / 8.2 * 2, 0).gate).toBeGreaterThan(.99);
    expect(structureAt(s, 8.2, Math.PI, 100)).toMatchObject({ shift: 0, log: 0 });
  });
  it('uses the shader\'s numbers', () => {
    const vec = (name: string) => shader.match(new RegExp(`const ${name} = vec4f\\(([^)]*)\\)`))![1]!.split(',').map(Number);
    vec('PERIOD').forEach((v, i) => expect(v).toBe(STRUCTURE_PERIODS[i]));
    vec('LOG_GAIN').forEach((v, i) => expect(v).toBeCloseTo(LOG_GAIN[i]!, 5));
    vec('SHIFT_GAIN').forEach((v, i) => expect(v).toBeCloseTo(SHIFT_GAIN[i]!, 5));
  });
});

it('gives the warm gas the contrast of its own turbulence, in the march and its twin', () => {
  expect(VT_WARM_CONTRAST).toBeCloseTo(WARM_CONTRAST, 2);
  expect(vtSampleSrc).toContain(`const VT_WARM_CONTRAST: f32 = ${VT_WARM_CONTRAST};`);
});
