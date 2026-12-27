import { expect, it } from 'vitest';
import { findScenario } from '../../../../engine/views/measured';
import { generateProceduralSplats } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { armDepth, spheroidFit, stellarPattern } from '../../../../../../src/makers/galaxy/subsystems/stars/stellar-pattern';
import { buildGalaxyStructureContext, spiralArmAngleAtR } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { SCENE_RD } from '../../../../../../src/core/math/dynamics-units';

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

it('shares unwrapped arm phases and gives the younger stars the longer disc and the deeper arms', () => {
  const ctx = buildGalaxyStructureContext(findScenario('milky_way').params);
  const table = stellarPattern(ctx);
  const old = [0, 0], middle = [0, 0];
  for (let i = 1; i < 256; i++) {
    const j = 20 + i * 12;
    for (let a = 0; a < 4; a++) {
      expect(table[j + a]).toBe(Math.fround(spiralArmAngleAtR(ctx, a, i / 64)));
    }
    const r = i / 64, ring = Math.exp(-r / SCENE_RD) * 2 * Math.PI * r / 64;
    old[0]! += table[j + 8]! * ring; old[1]! += table[j + 8]! * ring * r;
    middle[0]! += table[j + 9]! * ring; middle[1]! += table[j + 9]! * ring * r;
    expect(table[j + 10]).toBeCloseTo(armDepth(ctx.params.armStrength, ctx.wFlocc), 6);
    expect(table[j + 11]).toBeGreaterThan(table[j + 10]!);
    expect(table[j + 11]).toBeLessThanOrEqual(1);
  }
  // Unit light over the disc, in both.
  expect(old[0]).toBeCloseTo(1, 1); expect(middle[0]).toBeCloseTo(1, 1);
  expect(middle[1]! / middle[0]!).toBeGreaterThan(1.1 * old[1]! / old[0]!);
  expect(table[19]).toBe(0);
  expect(stellarPattern({ ...ctx, placedPopulations: true })[19]).toBe(1);
  expect(stellarPattern()[19]).toBe(1);
});

it('gives a context from the catalogue worker the same rows', () => {
  const { structureCtx } = generateProceduralSplats({ ...findScenario('milky_way').params, nStellar: 800, nDustEmit: 64 });
  expect(stellarPattern(structuredClone(structureCtx))).toEqual(stellarPattern(structureCtx));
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
    expect(halo.slice(4, 8)).toEqual(Float32Array.from(spheroidFit(n)));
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
