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

it('packs halo scale, flattening and normalized profile after the arm rows', () => {
  const p = findScenario('milky_way').params;
  for (const gcSwarm of [0, .65]) {
    const table = stellarPattern(buildGalaxyStructureContext({ ...p, gcSwarm }));
    const halo = table.slice(20 + 256*12);
    expect(halo[0]).toBeCloseTo(gcSwarm ? 2.65 : 1.75);
    expect(halo[1]).toBeCloseTo(Math.max(.52, p.bulgeFlat*.95));
    const n = gcSwarm ? 2.4 : 1.6;
    expect(halo[2]).toBeCloseTo(n);
    expect(halo.slice(4)).toEqual(Float32Array.from(spheroidFit(n)));
    // Drawn in a sphere of radius 8: the light ends on it, at either flattening.
    const drawn = stellarPattern(buildGalaxyStructureContext({ ...p, gcSwarm }), 8).slice(20 + 256*12);
    spheroidFit(n, 8 / (drawn[0]! * Math.max(1, drawn[1]!))).forEach((x, i) => expect(drawn[4 + i]! / x).toBeCloseTo(1, 5));
    expect(drawn[3]).toBeGreaterThan(0);
  }
});

it('fades a bounded spheroid to zero at its edge and keeps its luminosity', () => {
  for (const [n, edge] of [[1.6, 8 / 1.75], [2.4, 8 / 2.65], [4, 20], [8, 16]] as const) {
    const [b, p, scale, floor] = spheroidFit(n, edge);
    const rho = (r: number) => scale * r ** -p * Math.exp(-b * r ** (1 / n)) - floor;
    expect(Math.abs(rho(edge))).toBeLessThan(1e-9 * rho(1));
    // Surface brightness just inside the edge: no step against an empty sky.
    const sky = (R: number) => {
      const half = Math.sqrt(edge * edge - R * R);
      let sum = 0;
      for (let i = 0; i < 400; i++) sum += rho(Math.hypot(R, half * (i + .5) / 400)) * half / 200;
      return sum;
    };
    expect(sky(.99 * edge) / sky(1)).toBeLessThan(1e-3);
    let sum = 0;
    for (let x = -20; x < Math.log(edge); x += .002) sum += 4 * Math.PI * Math.exp(3 * x) * rho(Math.exp(x)) * .002;
    expect(sum).toBeCloseTo(1, 2);
  }
});
