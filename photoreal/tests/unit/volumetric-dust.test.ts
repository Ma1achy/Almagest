import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { PRESETS } from '../../src/photometric/procedural';
import { emitFractalDustSubsystem } from '../../src/photometric/subsystems/fractal-dust';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { SplatBufferWriter } from '../../src/photometric/subsystems/writer';
import types from '../../src/shaders/photometric/splat-types.wgsl?raw';

// Run the actual shader maths without a device or a second CPU implementation.
function sampleDust(body: string, count = 4): Float32Array {
  const code = `
    ${types.slice(types.indexOf('fn hash3_u01'), types.indexOf('fn eval_dust_filament_3d('))}
    ${types.slice(types.indexOf('fn dust_axes'), types.indexOf('fn eval_dust_filament_3d_tex'))}
    @group(0) @binding(0) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main() {
      ${body}
    }`;
  const result = new Float32Array(count);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
  return result;
}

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

  it('integrates beyond the midpoint, preserves paired mass and fades unresolved chords', () => {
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
    expect(result[0]! + result[1]!).toBeCloseTo(2, 5);
    expect(result[2]).toBe(1);
  });

  it('keeps the full resolved octave up to detector Nyquist', () => {
    const result = sampleDust(`
      let p = vec3f(0.012, -0.031, 0.006);
      let phase = vec3f(0.3, 1.0, -0.8);
      result[0] = dust_log_density(p, phase, 0.26 / 120.0);
      result[1] = dust_log_density(p, phase, 0.50 / 120.0);
      result[2] = dust_log_density(p, phase, 0.51 / 120.0);
      result[3] = dust_log_density(p, phase, 0.49 / 240.0);
    `);
    expect(result[0]).toBe(result[1]);
    expect(result[1]).not.toBeCloseTo(result[2]!, 5);
    expect(result[1]).not.toBeCloseTo(result[3]!, 5);
  });

  it('retains transverse structure after chord integration in an edge-on cloud', () => {
    const profile = sampleDust(
      `
      let axes = vec3f(0.1, 0.05, 0.01);
      let phase = vec3f(1.0, 0.3, -1.0);
      for (var i = 0u; i < 64u; i++) {
        let p = vec3f((f32(i) - 32.0) * 0.008, 0.0, 0.2);
        result[i] = dust_chord(p, vec3f(0, 1, 0), axes, phase, 1.38, 0.0008);
      }
    `,
      64,
    );
    // D1's early octave fade left an RMS adjacent difference of 0.019.
    const energy = profile.slice(1).reduce((sum, v, i) => sum + (v - profile[i]!) ** 2, 0);
    expect(Math.sqrt(energy / (profile.length - 1))).toBeGreaterThan(0.06);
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
  // Reference integrals recorded before D1 at b568cd2. Include a partially
  // activated rank and pools either side of the density scaling pivot.
  it.each([
    [128, 0.1, 0.16529726636686562],
    [1600, 0.6, 1.469981229662127],
    [4600, 0.6, 1.4870252962286736],
    [7200, 0.6, 1.4835991917000901],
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
