import { expect, it } from 'vitest';
import { localCavity } from '../../src/photometric/subsystems/local-ism';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { atomicColumn } from '../../src/photometric/physics/gas/profiles';
import { buildGasMaps, HALPHA_PER_SFR, HALPHA_UNIT } from '../../src/photometric/physics/dust/gas-maps';
import { dustSmooth } from '../../src/photometric/physics/dust/density';
import { radialSummary } from '../../src/photometric/dust-metrics';

it('conserves measured MW HI through the centre, solar plateau, outer peak and tail', () => {
  const g = buildGalaxyStructureContext(findScenario('milky_way')!.params).gas!.tables.profiles;
  const copy = structuredClone(g);
  expect(g.sigmaHI(2)).toBeLessThan(g.sigmaHI(8.2));
  expect(g.sigmaHI(11.5)).toBeGreaterThan(g.sigmaHI(8.2));
  expect(g.sigmaHI(34.25) / g.sigmaHI(30.5)).toBeCloseTo(Math.exp(-1), 9);
  let mass = 0;
  for (let i = 0; i < 90000; i++) {
    const r = (i + .5) / 1000;
    mass += atomicColumn(copy, r) * 2000 * Math.PI * r;
    if (i % 500 === 499)
      expect((mass + g.outside('HI', r + .0005)) / g.masses.mHI).toBeCloseTo(1, 6);
  }
  expect(mass / g.masses.mHI).toBeCloseTo(1, 6);
});

it('resolves MW atomic lanes and the solar annulus without adding gas', () => {
  const gas = buildGalaxyStructureContext(findScenario('milky_way')!.params).gas!;
  const g = gas.tables.profiles, k = gas.kpcPerUnit, m = buildGasMaps(gas);
  // The clipmap and the continuous field must reconstruct one wall.
  const c = localCavity(k, gas.frame.params.localIsm ?? 0, gas.frame.params.localBubble);
  expect(c.slice(0, 5)).toEqual(m.params.slice(4, 9));
  expect(c[6]).toBe(m.params[9]);
  expect(c[7]).toBeCloseTo(m.params[10]! / m.params[7]!, 6);
  expect(localCavity(k, 0)[5]).toBe(1);
  const n = m.params[3]!;
  let luminosity = 0, young = 0;
  for (let i = 0; i < n; i++) {
    const r = m.rMin * Math.exp(i * m.lnSpan / n);
    const area = Math.PI * r * r * Math.expm1(2 * m.lnSpan / n) / n;
    for (let j = 0; j < n; j++) {
      luminosity += m.aux[4 * (i*n+j) + 1]! * area;
      young += m.aux[4 * (i*n+j) + 2]! * area;
    }
  }
  expect(young).toBeCloseTo(1, 5);
  expect(luminosity * HALPHA_UNIT / HALPHA_PER_SFR).toBeCloseTo(g.masses.mH2 / g.masses.depletion, 2);
  for (const r of [.5 * g.r25, .7 * g.r25]) {
    const i = Math.round(Math.log(r / (m.rMin * k)) / m.lnSpan * m.params[2]! - .5);
    const row = Array.from({ length: n }, (_, j) => {
      const o = 4 * (i * n + j);
      return m.map[o]! + m.map[o + 1]! + m.map[o + 2]! + m.map[o + 3]!;
    });
    // Periodic +/-300 pc azimuthal box on the diffuse column.
    const width = Math.round(.3 * n / (2 * Math.PI * r));
    const box = row.map((_, j) => {
      let sum = 0;
      for (let d = -width; d <= width; d++) sum += row[(j + d + n) % n]!;
      return sum;
    }).sort((a, b) => a - b);
    expect(box[n - 1]! / box[Math.floor(.2 * n)]!).toBeGreaterThanOrEqual(3);
  }
  // Average over the annulus. A single ray through the Local Bubble
  // preferentially removes low-z dust. Li+2018 h=103 pc, exponential
  // rms=sqrt(2) h. Edenhofer+2024 local volume gives ~178 pc.
  let sum = 0, z2 = 0;
  for (let i = 0; i < 128; i++) {
    const a = i * Math.PI / 64;
    for (let z = -3000; z <= 3000; z += 10) {
      const rho = dustSmooth(m, [8.2 * Math.cos(a) / k, 8.2 * Math.sin(a) / k, z / (1000 * k)]);
      sum += rho;
      z2 += rho * z * z;
    }
  }
  expect(Math.sqrt(z2 / sum)).toBeGreaterThan(100);
  expect(Math.sqrt(z2 / sum)).toBeLessThan(200);
  // Planck GNILC polar apertures (tools/milky-way/sky.py). Check
  // the smooth field independently of the packet renderer, with the
  // same 25% A_V tolerance as the all-sky harness.
  for (const [sign, av] of [[1, .04027], [-1, .03936]] as const) {
    let column = 0;
    for (let d = 1; d < 3000; d += 2) {
      column += dustSmooth(m, [8.2 / k, 0, (20.8 + sign*d) / (1000*k)]) * .002 / k;
    }
    expect(Math.abs(1.086 * column / av - 1)).toBeLessThan(.25);
  }
  const profile = Array.from({ length: 16 }, (_, i) => {
    let tau = 0;
    for (let j = 0; j < 64; j++) tau += gas.diffuseTauFaceOn((i + .5) * g.rd / 4, (j + .5) * Math.PI / 32);
    return tau / 64;
  });
  const { tauV0RT } = radialSummary(profile);
  expect(tauV0RT).toBeGreaterThanOrEqual(.5);
  expect(tauV0RT).toBeLessThanOrEqual(1.5);
});
