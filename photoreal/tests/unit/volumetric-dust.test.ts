import { describe, expect, it, vi } from 'vitest';
import { sampleDust } from './dust-wgsl';
import { PRESETS } from '../../src/photometric/procedural';
import { emitFractalDustSubsystem } from '../../src/photometric/subsystems/fractal-dust';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { SplatBufferWriter } from '../../src/photometric/subsystems/writer';

// These pre-G2 byte/height oracles describe the explicit g2=0 control.
vi.mock('../../src/photometric/physics/galaxy-model', async original => ({
  ...await original<typeof import('../../src/photometric/physics/galaxy-model')>(), USE_GAS_FIELD: false,
}));

describe('volumetric dust', () => {
  it('undoes whitening for equal physical steps on a rotated 20:1 cloud', () => {
    const result = sampleDust(`
      let frame = dust_axes(vec3f(3, 4, 0), vec3f(-8, 6, 0), vec3f(0, 0, 100));
      let step = vec3f(5, 10, 100) * 0.01 * frame;
      result[0] = step.x;
      result[1] = step.y;
      result[2] = step.z;
    `);
    for (const value of result.slice(0, 3)) expect(value).toBeCloseTo(0.01, 6);
  });

  it('conserves the face-on column and confines grazing extinction to the cold core', () => {
    const [face, plane, wing, oblique] = sampleDust(`
      result[0] = dust_core(0.0, 1.0);
      result[1] = dust_core(0.0, 0.0);
      result[2] = dust_core(1.0, 0.0);
      result[3] = dust_core(0.0, -0.5);
    `);
    expect(face).toBeCloseTo(1, 6);
    expect(plane).toBeCloseTo(4, 6);
    expect(wing).toBeCloseTo(4 * Math.exp(-7.5), 6);
    expect(oblique).toBeCloseTo(4 / Math.sqrt(4.75), 6);
  });

  it('retains grazing columns and confines strong ridges to dense gas', () => {
    const [wing, ridge, grazing, normal] = sampleDust(`
      result[0] = dust_envelope(5.0, 0.005, 1.0, 0.0, 0.0);
      result[1] = dust_envelope(5.0, 0.5, 1.0, 0.0, 0.0);
      result[2] = dust_envelope(1.0, 0.5, 1.0, 1.0, 0.0);
      result[3] = dust_envelope(1.0, 0.5, 1.0, 1.0, -1.0);
    `);
    expect(wing).toBeGreaterThan(1);
    expect(wing).toBeLessThan(1.5);
    expect(ridge).toBeCloseTo(5, 6);
    expect(grazing).toBeCloseTo(1, 6);
    expect(normal).toBeCloseTo((1 - Math.exp(-2)) / 2, 6);
  });

  it('integrates beyond the midpoint, stays positive and fades unresolved chords', () => {
    const result = sampleDust(`
      let p = vec3f(0.42, 0.23, 0.0);
      let d = vec3f(0.0, 0.0, 1.0);
      let f = vec3f(0.1, 0.05, 0.005);
      let phase = vec3f(1.0, 0.3, -1.0);
      result[0] = dust_chord(p, d, f, phase, 1.3, 0.01);
      result[1] = dust_chord(-p, d, f, phase, 1.3, 0.01);
      result[2] = dust_chord(p, d, f, phase, 1.3, 0.04);
      result[3] = dust_chord(p, vec3f(0.0), f, phase, 1.3, 0.01);
    `);
    expect(result[0]).not.toBeCloseTo(result[3]!, 5);
    expect(result[0]).not.toBeCloseTo(1, 4);
    expect(result[1]).toBeGreaterThan(0);
    expect(result[2]).toBe(1);
  });

  it('keeps sub-splat detail inside the projected core', () => {
    const [limit, fine, coarse] = sampleDust(`
      result[0] = dust_limit();
      result[1] = dust_frequency(vec3f(0.01));
      result[2] = dust_frequency(vec3f(0.05));
    `);
    expect(limit).toBe(3);
    expect(fine).toBeGreaterThan(coarse!);
  });

  it('integrates symmetrically with equal weights at one sigma', () => {
    const [forward, reverse, plus, minus] = sampleDust(`
      let p = vec3f(0.1, -0.2, 0.3);
      let d = vec3f(0.0, 0.6, 0.8);
      let f = vec3f(0.08, 0.04, 0.02);
      let phase = vec3f(1.0, 0.3, -1.0);
      result[0] = dust_chord(p, d, f, phase, 1.3, 0.00015);
      result[1] = dust_chord(p, -d, f, phase, 1.3, 0.00015);
      let band = dust_frequency(f);
      let stretched = f * vec3f(0.68, 0.95, 1.0) * band;
      result[2] = dust_sample((p + d) * stretched, phase, 0.00015 * band, 1.3);
      result[3] = dust_sample((p - d) * stretched, phase, 0.00015 * band, 1.3);
    `);
    expect(forward).toBe(reverse);
    expect(plus).not.toBeCloseTo(minus!, 4);
    expect(forward).toBeCloseTo((plus! + minus!) / 2, 5);
  });

  it('normalises foreground shells and transitions to the distant chord', () => {
    const [uniform, disabled, distant, chord] = sampleDust(`
      let p = vec3f(0.2, 0.0, 0.0);
      let d = vec3f(0, 0, 1);
      let f = vec3f(0.08, 0.04, 0.02);
      let phase = vec3f(1.0, 0.3, -1.0);
      result[0] = dust_foreground(p, d, f, phase, 1.3, 0.14, 0.14, 0.1, 0.3);
      result[1] = dust_foreground(p, d, f, phase, 0.0, 0.14, 0.14, 0.01, 0.002);
      result[2] = dust_foreground(p, d, f, phase, 1.3, 0.5, 0.5, 0.01, 0.002);
      result[3] = dust_chord(p, d, f, phase, 1.3, 0.001);
    `);
    expect(uniform).toBeCloseTo(1, 6);
    expect(disabled).toBe(1);
    expect(distant).toBe(chord);
    expect(chord).not.toBeCloseTo(1, 4);
  });

  it('fades smoothly to the analytic column at the outer scale', () => {
    const [resolved, fading, edge, beyond] = sampleDust(`
      for (var i = 0u; i < 4u; i++) {
        let pixel = array<f32,4>(0.006, 0.0199, 0.020, 0.024);
        result[i] = dust_chord(vec3f(0.1), vec3f(0,1,0), vec3f(0.05), vec3f(0.3), 1.38, pixel[i]);
      }
    `);
    expect(resolved).not.toBeCloseTo(1, 2);
    expect(fading).toBeCloseTo(1, 3);
    expect(edge).toBe(1);
    expect(beyond).toBe(1);
  });

  it.each([1600, 7200])(
    'keeps the cold layer inside the target height range at pool size %i',
    (count) => {
      const p = {
        ...PRESETS.spiral,
        seed: 628,
        bar: 0,
        knots: 0,
        armStrength: 0,
        warpStrength: 0,
        thick: 0.1,
        dust: 0.6,
      };
      const writer = new SplatBufferWriter(count);
      let mass = 0;
      let moment = 0;
      writer.emit = ({ x, y, z, sx, sy, sz, tauV0 }) => {
        const r = Math.hypot(x, y);
        if (r > 0.35) {
          const dz = z - 0.012 * Math.sin(3 * Math.atan2(y, x) + r * 2.5);
          const m = (tauV0 * sx * sy * sz) / Math.min(sx, sy, sz);
          mass += m;
          moment += m * (dz * dz + sz * sz);
        }
        return writer.count++;
      };
      emitFractalDustSubsystem(writer, buildGalaxyStructureContext(p), count, 20, true);
      const ratio = Math.sqrt(moment / mass) / (0.68 * p.thick);
      expect(ratio).toBeGreaterThan(1 / 3);
      expect(ratio).toBeLessThan(0.5);
    },
  );
  // D1 integrals after changing the shared shock, fork and spur geometry. Include a partially
  // activated rank and pools either side of the density scaling pivot.
  it.each([
    [128, 0.1, 0.16869805390542814],
    [1600, 0.6, 1.4517192888156893],
    [4600, 0.6, 1.4756143526713448],
    [7200, 0.6, 1.4743935227396197],
  ] as const)('conserves the %i-cloud mass and absorbed luminosity', (count, dust, budget) => {
    const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, seed: 628, dust });
    const writer = new SplatBufferWriter(count);
    let mass = 0;
    let light = 0;
    writer.emit = ({ tauV0, sx, sy, sz, lum1e6Lsun }) => {
      mass += (tauV0 * sx * sy * sz) / Math.min(sx, sy, sz);
      light += lum1e6Lsun;
      return writer.count++;
    };
    emitFractalDustSubsystem(writer, ctx, count, 20);
    expect(mass).toBeCloseTo(budget, 7);
    expect(light).toBeCloseTo(20, 5);
  });
  it('replays identical packed records after reusing the scratch buffer', () => {
    function generate(seed: number) {
      const ctx = buildGalaxyStructureContext({ ...PRESETS.spiral, seed, dust: 0.6 });
      const writer = new SplatBufferWriter(512);
      emitFractalDustSubsystem(writer, ctx, 512, 20, true);
      expect(writer.count).toBe(512);
      return writer.words;
    }
    const first = generate(628);
    expect(generate(629)).not.toEqual(first);
    expect(generate(628)).toEqual(first);
  });
});
