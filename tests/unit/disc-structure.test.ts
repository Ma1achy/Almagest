import { SAMPLE_WGSL as vtSampleSrc } from '../../src/photometric/volume/sample-wgsl';
import { VT_CALM } from '../../src/photometric/volume/sample-twin';
import { CALM } from '../../src/photometric/physics/dust/gas-maps';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { barFront } from '../../src/photometric/physics/gas/gas-field';
import { source as shader } from '../../src/photometric/physics/dust/gas-compute';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import {
  COMPLEX_PEAK, COMPLEX_SHARE, COMPLEX_SIZES, COMPLEX_TWIST, armScatter, discStructure, laneWidth, LOG_GAIN, patchGain, SHIFT_GAIN, holesAt, HOLE_RIM, HOLE_FULL, HOLE_SUN, holeSetting, STRUCTURE_LOCAL, STRUCTURE_PERIODS, structureAt, wanderWidth,
} from '../../src/photometric/physics/gas/disc-structure';

const mw = buildGalaxyStructureContext(findScenario('milky_way')!.params);
describe('kiloparsec structure of the gas disc', () => {
  it('has unit spread, and unit mean as a density', () => {
    const base = { ...discStructure(mw), sun: 0, calm: false }, n = 60;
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
    expect(laneWidth(8.15)).toBeCloseTo(.238, 3);
  });
  it('leaves the measured neighbourhood of the Sun alone and drops octaves a reader cannot hold', () => {
    const s = discStructure(mw);
    expect(s.sun).toBe(1);
    expect(structureAt(s, 8.2, 0, 0).gate).toBeCloseTo(0, 9);
    expect(structureAt(s, 8.2, 3 * STRUCTURE_LOCAL / 8.2 * 2, 0).gate).toBeGreaterThan(.99);
    expect(structureAt(s, 8.2, Math.PI, 100)).toMatchObject({ shift: 0, log: 0 });
  });
  it('opens holes that keep the gas and cover the measured share of the disc', () => {
    const base = { ...discStructure(mw), sun: 0, calm: false }, setting = { share: HOLE_SUN, reach: 1.5 }, n = 260;
    let gas = 0, open = 0, count = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (i + .5) / n * 24 + 3, y = (j + .5) / n * 24 + 3;
      const g = holesAt(base, setting, Math.hypot(x, y), Math.atan2(y, x), .02, 1, 1);
      gas += g; open += g < .95 ? 1 : 0; count++;
    }
    expect(Math.abs(gas / count - 1)).toBeLessThan(.05);
    expect(open / count).toBeGreaterThan(.2);
    expect(open / count).toBeLessThan(.5);
    expect(HOLE_FULL * HOLE_SUN).toBeCloseTo(1 - .6 ** (1 / 3), 9);
    // More star formation opens more holes, a thinner layer smaller ones.
    expect(holeSetting(5, .1).share).toBeGreaterThan(holeSetting(1, .1).share);
    expect(shader).toContain(`const HOLE_RIM = ${HOLE_RIM.toFixed(6)};`);
  });
  it('uses the shader\'s numbers', () => {
    const vec = (name: string) => shader.match(new RegExp(`const ${name} = array<f32, 5>\\(([^)]*)\\)`))![1]!.split(',').map(Number);
    const three = (name: string) => shader.match(new RegExp(`const ${name} = array<f32, 3>\\(([^)]*)\\)`))![1]!.split(',').map(Number);
    three('COMPLEX_SIZE').forEach((v, i) => expect(v).toBe(COMPLEX_SIZES[i]));
    three('COMPLEX_TWIST').forEach((v, i) => expect(v).toBe(COMPLEX_TWIST[i]));
    three('COMPLEX_SHARE').forEach((v, i) => expect(v).toBeCloseTo(COMPLEX_SHARE[i]!, 5));
    expect(shader).toContain(`const COMPLEX_PEAK = ${COMPLEX_PEAK}.;`);
    vec('PERIOD').forEach((v, i) => expect(v).toBe(STRUCTURE_PERIODS[i]));
    vec('LOG_GAIN').forEach((v, i) => expect(v).toBeCloseTo(LOG_GAIN[i]!, 5));
    vec('SHIFT_GAIN').forEach((v, i) => expect(v).toBeCloseTo(SHIFT_GAIN[i]!, 5));
  });
});

// The one-sum noise was chosen on pictures in which the warm gas takes all of it. Its own turbulence would leave it CALM (.81) calm; the
// two have not been compared on this noise.
it('gives the warm gas all of the noise, in the march and its twin', () => {
  expect(VT_CALM).toBe(0);
  expect(CALM).toBeCloseTo(.81, 2);
  expect(vtSampleSrc).toContain(`const VT_CALM: f32 = ${VT_CALM.toFixed(1)};`);
});

it.each([1, -1] as const)('draws bar lanes on the leading sides, into the nuclear ring, and none without a bar (winding %i)', winding => {
  const ctx = buildGalaxyStructureContext({ ...PRESETS.barred, winding }), gas = ctx.gas!, k = gas.kpcPerUnit;
  const length = ctx.params.barLen, flow = gas.tables.bar;
  const lead = (r: number) => {
    const { centre, front } = barFront(ctx, flow, r)[0];
    // The disc turns against the winding of its trailing arms.
    return { front, angle: -winding * (centre - ctx.barAngleRad) };
  };
  const mid = lead(.5 * length);
  expect(mid.front).toBeGreaterThan(.03);
  expect(mid.angle).toBeGreaterThan(0);
  expect(mid.angle).toBeLessThan(Math.PI / 4);
  // Offset from the axis more and more towards the ring.
  let last = 0;
  for (let u = .7; u > .2; u -= .05) { const { front, angle } = lead(u * length); if (!front) break; expect(angle).toBeGreaterThanOrEqual(last - .08); last = angle; }
  const [{ centre }] = barFront(ctx, flow, .5 * length), at = (phi: number) => gas.sigma('H2', .5 * length * k, phi);
  let mean = 0;
  for (let j = 0; j < 128; j++) mean += at(j * Math.PI / 64) / 128;
  expect(Math.max(...[-.1, -.05, 0, .05, .1].map(d => at(centre + d))) / mean).toBeGreaterThan(2);
  const plain = buildGalaxyStructureContext({ ...PRESETS.spiral, bar: 0, winding });
  expect(barFront(plain, plain.gas!.tables.bar, .3)[0].front).toBe(0);
});
