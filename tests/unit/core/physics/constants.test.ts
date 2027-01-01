import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as physics from '../../../../src/core/physics/constants';

it('loads the light laws in the standalone Node generators', () => {
  const inputs = ['cie.ts', 'planck.ts'].map(file => new URL(`../../../../src/core/physics/light/${file}`, import.meta.url));
  const imports = inputs.map(file => `import ${JSON.stringify(file.href)};`).join('\n');
  expect(() => execFileSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '--eval', imports],
    { stdio: 'pipe' })).not.toThrow();
});

it('uses the CODATA 2018 SI values and their derived constants', () => {
  expect(physics.gravityM3KgS2).toBe(6.67430e-11);
  expect(physics.protonKg).toBe(1.67262192369e-27);
  expect(physics.atomicMassKg).toBe(1.66053906660e-27);
  expect(physics.gasConstantJMolK).toBeCloseTo(8.31446261815324, 13);
  expect(physics.stefanWm2K4 * 1e8).toBeCloseTo(5.670374419, 9);
  expect(physics.planckJs * physics.lightSpeedMS / physics.boltzmannJK * 100).toBeCloseTo(1.438776877504, 12);
});

it('uses the IAU solar mass parameter and the geometrical parsec', () => {
  expect(physics.solarMassKg * physics.gravityM3KgS2).toBe(1.3271244e20);
  expect(physics.parsecM / 1e16).toBeCloseTo(3.0856775814913673, 14);
  expect(physics.solarLuminosityW / (4 * Math.PI * physics.astronomicalUnitM ** 2)).toBeCloseTo(1361, 0);
  expect(physics.solarTemperatureK).toBe(5772);
});

it('gives Rust the same constants and rounds only at the shader boundary', () => {
  const rust = readFileSync('src/core/physics/constants.gen.rs', 'utf8');
  for (const [key, value] of Object.entries(physics)) {
    const name = key.replace(/[A-Z]/g, c => '_' + c).toUpperCase();
    expect(rust, 'Run tools/build/constants.mjs').toContain(`pub const ${name}: f64 = ${value.toExponential()};`);
  }
  function shader(path: URL, pattern: RegExp) {
    return Math.fround(Number(pattern.exec(readFileSync(path, 'utf8'))?.[1]));
  }
  expect(shader(new URL('../../../../src/engine/simulate/particles/thermal.wgsl', import.meta.url), /PARTICLE_STEFAN_WM2K4: f32 = ([^;]+)/)).toBe(Math.fround(physics.stefanWm2K4));
  expect(shader(new URL('../../kinds/land/planet/land/page/land.wgsl', import.meta.url), /glow_at\(i, flat_heat\).a \* ([^;]+)/)).toBe(Math.fround(physics.stefanWm2K4));
  expect(shader(new URL('../../../../src/engine/render/debug-picture/pass.wgsl', import.meta.url), /TEN_PC_M: f32 = ([^;]+)/)).toBe(Math.fround(physics.parsecM * 10));
});
