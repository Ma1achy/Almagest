import { expect, it } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { spheroidFit, stellarPattern } from '../../src/photometric/stellar-volume';
import { buildGalaxyStructureContext, spiralArmAngleAtR } from '../../src/photometric/subsystems/galaxy-field';

it('normalizes the spheroid luminosity independently of its Sérsic index', () => {
  for (const n of [.7, 1, 2, 4, 8]) {
    const [b, p, scale] = spheroidFit(n);
    let sum = 0;
    for (let x = -20; x < 14; x += .005) {
      const r = Math.exp(x);
      sum += 4 * Math.PI * scale * r ** (3 - p) * Math.exp(-b * r ** (1 / n)) * .005;
    }
    expect(sum).toBeCloseTo(1, 4);
  }
});

it('shares unwrapped arm phases and reverses the lane offset across corotation', () => {
  const ctx = buildGalaxyStructureContext(findScenario('milky_way').params);
  const table = stellarPattern(ctx);
  const offsets = [];
  for (let i = 1; i < 256; i++) {
    const j = 20 + i * 12;
    for (let a = 0; a < 4; a++) {
      expect(table[j + a]).toBe(Math.fround(spiralArmAngleAtR(ctx, a, i / 64)));
    }
    offsets.push(table[j + 8]! * ctx.winding);
  }
  expect(offsets[0]).toBeGreaterThan(0);
  expect(offsets.at(-1)).toBeLessThan(0);
  expect(table[19]).toBe(0);
  expect(stellarPattern({ ...ctx, placedPopulations: true })[19]).toBe(1);
  expect(stellarPattern()[19]).toBe(1);
});
