import vtSampleSrc from '../../src/shaders/photometric/volume/vt-sample.wgsl?raw';
import { VT_CALM } from '../../src/photometric/volume/sample-twin';
import { CALM } from '../../src/photometric/physics/dust/gas-maps';
import { describe, expect, it } from 'vitest';
import shader from '../../src/shaders/photometric/gas-maps.wgsl?raw';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import {
  armScatter, discStructure, laneWidth, LOG_GAIN, patchGain, SHIFT_GAIN, holesAt, HOLE_RIM, HOLE_FULL, HOLE_SUN, holeSetting, STRUCTURE_LOCAL, STRUCTURE_PERIODS, structureAt, wanderWidth,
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
    expect(laneWidth(8.15)).toBeCloseTo(.168, 3);
  });
  it('leaves the measured neighbourhood of the Sun alone and drops octaves a reader cannot hold', () => {
    const s = discStructure(mw);
    expect(s.sun).toBe(1);
    expect(structureAt(s, 8.2, 0, 0).gate).toBeCloseTo(0, 9);
    expect(structureAt(s, 8.2, 3 * STRUCTURE_LOCAL / 8.2 * 2, 0).gate).toBeGreaterThan(.99);
    expect(structureAt(s, 8.2, Math.PI, 100)).toMatchObject({ shift: 0, log: 0 });
  });
  it('opens holes that keep the gas and cover the measured share of the disc', () => {
    const base = { ...discStructure(mw), sun: 0 }, setting = { share: HOLE_SUN, reach: 1.5 }, n = 260;
    let gas = 0, open = 0, count = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (i + .5) / n * 24 + 3, y = (j + .5) / n * 24 + 3;
      const g = holesAt(base, setting, Math.hypot(x, y), Math.atan2(y, x), .02, 1, 1);
      gas += g; open += g < .95 ? 1 : 0; count++;
    }
    expect(Math.abs(gas / count - 1)).toBeLessThan(.05);
    expect(open / count).toBeGreaterThan(.25);
    expect(open / count).toBeLessThan(.5);
    expect(HOLE_FULL * HOLE_SUN).toBeCloseTo(1 - .6 ** (1 / 3), 9);
    // More star formation opens more holes, a thinner layer smaller ones.
    expect(holeSetting(5, .1).share).toBeGreaterThan(holeSetting(1, .1).share);
    expect(shader).toContain(`const HOLE_RIM = ${HOLE_RIM.toFixed(6)};`);
  });
  it('uses the shader\'s numbers', () => {
    const vec = (name: string) => shader.match(new RegExp(`const ${name} = array<f32, 5>\\(([^)]*)\\)`))![1]!.split(',').map(Number);
    vec('PERIOD').forEach((v, i) => expect(v).toBe(STRUCTURE_PERIODS[i]));
    vec('LOG_GAIN').forEach((v, i) => expect(v).toBeCloseTo(LOG_GAIN[i]!, 5));
    vec('SHIFT_GAIN').forEach((v, i) => expect(v).toBeCloseTo(SHIFT_GAIN[i]!, 5));
  });
});

it('gives the warm gas the contrast of its own turbulence, in the march and its twin', () => {
  expect(VT_CALM).toBeCloseTo(CALM, 2);
  expect(vtSampleSrc).toContain(`const VT_CALM: f32 = ${VT_CALM};`);
});
