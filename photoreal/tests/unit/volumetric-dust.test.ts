import { describe, expect, it } from 'vitest';
import { sampleDust } from './dust-wgsl';
import { PRESETS } from '../../src/photometric/procedural';
import { emitFractalDustSubsystem } from '../../src/photometric/subsystems/fractal-dust';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { SplatBufferWriter } from '../../src/photometric/subsystems/writer';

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

  it('takes the resolved core mass out of the surrounding envelope', () => {
    // Integrate in fibre coordinates. The shear has constant Jacobian,
    // so the cell and its core acquire the same volume factor.
    // The two chord probes isolate the mass transfer from the log cascade.
    const [mass, peak, outside, hash] = sampleDust(`
      let phase = vec3f(0.0);
      let jitter = vec3f(hash3_u01(0u, 0u, 0u, 31u), hash3_u01(0u, 0u, 0u, 47u),
                         hash3_u01(0u, 0u, 0u, 59u));
      let centre = (0.25 + 0.5 * jitter) / 95.0;
      var integral = 0.0;
      for (var i = 0u; i < 250u; i++) {
        let r = (f32(i) + 0.5) * 0.001;
        let density = bok_density(centre + vec3f(r / 95.0, 0.0, 0.0), phase);
        integral += 0.001 * 12.5663706 * r * r * density;
      }
      result[0] = integral;
      // Invert the zero-phase shear to probe the physical spine.
      let x = centre.x / 0.2;
      let spine = vec3f(x, centre.y - 0.011 * sin(36.0 * x), centre.z - 0.011 * cos(36.0 * x));
      result[1] = dust_chord(spine, vec3f(0.0), vec3f(1.0), phase, 1.38, 0.0003);
      result[2] = dust_chord(vec3f(0.0), vec3f(0.0), vec3f(1.0), phase, 1.38, 0.0003)
                / exp(dust_log_density(vec3f(0.0), dust_fibre(vec3f(0.0), phase), phase, 0.0003, 1.38));
      result[3] = hash3_u01(0u, 2u, 3u, 0x9e3779b9u);
    `);
    expect(mass).toBeCloseTo(1, 4);
    expect(peak).toBeGreaterThan(20);
    expect(outside).toBeCloseTo(0.72, 5);
    // Unsigned multiply and shift witness for the CPU interpreter.
    expect(hash).toBe(0.4021175503730774);
  });

  it('bends the filament in three dimensions while keeping a narrow cross-section', () => {
    const [along, across, bent, tilted] = sampleDust(`
      let phase = vec3f(0.0);
      let origin = dust_fibre(vec3f(0.0), phase);
      let step = vec3f(0.01, -0.011 * sin(0.36), 0.011 * (1.0 - cos(0.36)));
      result[0] = length(dust_fibre(step, phase) - origin);
      result[1] = length(dust_fibre(vec3f(0.0, 0.01, 0.0), phase) - origin);
      result[2] = length(dust_fibre(vec3f(0.01, 0.0, 0.0), phase) - origin);
      result[3] = dust_fibre(vec3f(0.0, 0.0, 0.01), vec3f(0.0, 3.14159265, 0.0)).x;
    `);
    expect(across! / along!).toBeGreaterThan(3);
    expect(across! / along!).toBeLessThan(10);
    expect(bent).toBeGreaterThan(along!);
    expect(tilted).toBeCloseTo(along!, 5);
  });

  it('keeps the full resolved octave up to detector Nyquist', () => {
    const result = sampleDust(`
      let p = vec3f(0.012, -0.031, 0.006);
      let phase = vec3f(0.3, 1.0, -0.8);
      result[0] = dust_log_density(p, dust_fibre(p, phase), phase, 0.26 / 120.0, 1.38);
      result[1] = dust_log_density(p, dust_fibre(p, phase), phase, 0.50 / 120.0, 1.38);
      result[2] = dust_log_density(p, dust_fibre(p, phase), phase, 0.51 / 120.0, 1.38);
      result[3] = dust_log_density(p, dust_fibre(p, phase), phase, 0.49 / 240.0, 1.38);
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

it('keeps the resolved chord mean while opening holes and a thick tail', () => {
  // Sample independent cloud phases across the physical lattice. The three
  // quadrature points dilute the log contrast of the underlying density.
  const n = 4096;
  const vals = sampleDust(
    `
    for (var i = 0u; i < ${n}u; i++) {
      let phase = fract(vec3f(0.75487766, 0.56984029, 0.438579) * f32(i+1u)) * 6.28 - 3.14;
      result[i] = dust_chord(vec3f(0.14, 0.0, 0.2), vec3f(0, 1, 0),
        vec3f(0.1, 0.05, 0.01), phase, 1.38, 0.0003);
    }`,
    n,
  ).sort();
  const logs = vals.map(Math.log);
  const mu = logs.reduce((a, b) => a + b, 0) / n;
  const sigma = Math.sqrt(logs.reduce((a, b) => a + (b - mu) ** 2, 0) / n);
  expect(Math.abs(vals.reduce((a, b) => a + b, 0) / n - 1)).toBeLessThan(0.08);
  expect(sigma).toBeGreaterThan(1);
  expect(sigma).toBeLessThan(1.5);
  expect(vals[Math.floor(n * 0.1)]).toBeLessThan(0.15);
  expect(vals[n / 2]).toBeLessThan(0.7);
  expect(vals[Math.floor(n * 0.99)]).toBeGreaterThan(4);
}, 60000);
