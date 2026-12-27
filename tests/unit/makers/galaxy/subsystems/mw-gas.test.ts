import { expect, it } from 'vitest';
import { localCavity } from '../../../../../src/makers/galaxy/subsystems/local-ism';
import { findScenario } from '../../../engine/views/measured';
import { buildGalaxyStructureContext } from '../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { discDustRatio } from '../../../../../src/makers/galaxy/physics/gas/field';
import { dispersionHI, dispersionH2 } from '../../../../../src/makers/galaxy/physics/gas/flow/vertical';
import { atomicColumn } from '../../../../../src/makers/galaxy/physics/gas/profiles';
import { KPC, M_H, MSUN, TAU_V_PER_H } from '../../../../../src/core/light/spectrum-domain';
import { buildGasMaps, GAS_PARAM_VEC4, GAS_TABLE, hydrogenPerDust, HALPHA_PER_SFR, HALPHA_UNIT } from '../../../../../src/makers/galaxy/physics/dust/gas/maps';
import { bubble, cloudDensity, dustSmooth, solarLayer } from '../../../../../src/makers/galaxy/physics/dust/density';
import { radialSummary } from '../../../../../tools/dust/dust-metrics';

it('limits the measured Milky Way CO dispersion to the ring model', () => {
  const gas = (id: string) => buildGalaxyStructureContext(findScenario(id)!.params).gas!.tables.profiles;
  const mw = gas('milky_way'), spiral = gas('spiral');
  for (const radius of [.25, .5, 1]) {
    expect(dispersionH2(radius, mw)).toBe(4.5);  // Marasco+2017 arXiv:1707.00743: 4.4 +- 1.2 km/s
    expect(dispersionH2(radius, spiral)).toBeCloseTo(dispersionHI(radius) / 1.4, 6);
  }
});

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
  // Check the compact packet-march profile against the full 512² map.
  // Compare beyond the swept wall, where the cavity factor is one.
  const layer = solarLayer(gas);
  for (const pc of [-500, -260, 210, 350, 500]) {
    const z = (20.8 + pc) / (1000 * k);
    let rho = 0;
    for (let i = 0; i < 4; i++) {
      const d = Math.abs(z - layer[8]!) * layer[i + 4]!;
      rho += layer[i]! * (i === 3 ? Math.exp(-d) : 1 / Math.cosh(Math.PI * d / Math.sqrt(12)) ** 2);
    }
    expect(rho / dustSmooth(m, [8.2 / k, 0, z])).toBeCloseTo(1, 5);
  }
  // Edenhofer peaks locate the wall centre, with the same physical
  // transition thickness along both axes of the asymmetric ellipsoid.
  for (const sign of [-1, 1]) {
    const height = m.params[sign > 0 ? 8 : 9]!;
    const at = (offset: number) => bubble(m, m.params[4]!, m.params[5]!,
      m.params[6]! + sign * (height + offset * m.params[10]!));
    expect(at(-.5)).toBeCloseTo(0, 6);
    expect(at(0)).toBeCloseTo(.5, 6);
    expect(at(.5)).toBeCloseTo(1, 6);
  }
  const dustColumn = (r: number) => (g.sigmaHI(r) + g.sigmaH2(r)) *
    discDustRatio(g, r, gas.frame.params.dust);
  expect(dustColumn(11.5) / dustColumn(8.2)).toBeCloseTo(Math.exp(-.5), 6);
  const n = m.params[3]!;
  let luminosity = 0, young = 0;
  for (let i = 0; i < n; i++) {
    const r = m.rMin * Math.exp(i * m.lnSpan / n);
    const area = Math.PI * r * r * Math.expm1(2 * m.lnSpan / n) / n;
    for (let j = 0; j < n; j++) {
      luminosity += m.aux[4 * (i*n+j) + 1]! * area * m.params[4 * (GAS_PARAM_VEC4 - 1) + 1]!;
      young += m.aux[4 * (i*n+j) + 2]! * area;
    }
  }
  expect(young).toBeCloseTo(1, 5);
  // The 21 cm line's hydrogen, undone from the dust maps, is the disc's own (helium apart) where it has dust.
  const perDust = hydrogenPerDust(gas, m.rMin, m.lnSpan), warm = m.params[4 * (GAS_PARAM_VEC4 - 1) + 2]!;
  let atoms = 0;
  for (let i = 0; i < n; i++) {
    const r = m.rMin * k * Math.exp((i + .5) * m.lnSpan / n), area = r * r * m.lnSpan / n * 2 * Math.PI / n * KPC ** 2;
    const x = Math.min(Math.max((i + .5) * GAS_TABLE / n - .5, 0), GAS_TABLE - 1), a = Math.min(Math.floor(x), GAS_TABLE - 2);
    const gain = perDust[a]! + (x - a) * (perDust[a + 1]! - perDust[a]!);
    for (let j = 0; j < n; j++) atoms += (m.map[4 * (i * n + j) + 1]! + warm * m.map[4 * (i * n + j) + 2]!) * gain / TAU_V_PER_H * area;
  }
  expect(perDust.every((x) => x > 0)).toBe(true);
  expect(Math.abs(atoms * M_H / MSUN / ((g.outside('HI', m.rMin * k) - g.outside('HI', m.rMin * k * Math.exp(m.lnSpan))) / 1.36 ) - 1)).toBeLessThan(.02);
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
  // the smooth field and the measured clouds that stand in it, against
  // all-sky A_V.
  // Clouds stand there now, so each value is the mean over the cap, 10 degrees round the pole.
  for (const [sign, av] of [[1, .04027], [-1, .03936]] as const) {
    let column = 0;
    for (const [tilt, n] of [[0, 1], [4, 6], [8, 12]] as const) for (let q = 0; q < n; q++) {
      const s = Math.sin(tilt * Math.PI / 180), c = Math.cos(tilt * Math.PI / 180), a = 2 * Math.PI * q / n;
      for (let d = 2; d < 3000; d += 4) {
        const at = [(8.2 + d / 1000 * s * Math.cos(a)) / k, d / 1000 * s * Math.sin(a) / k, (20.8 + sign * d * c) / (1000 * k)] as const;
        column += (dustSmooth(m, at) + cloudDensity(m, at, 0)) * .004 / k / 19;
      }
    }
    console.log('pole', sign, (1.086 * column).toFixed(4), av);
    // The 3D map itself holds only .021 mag to the north and .015 to the south within 420 pc (Edenhofer+2024); the
    // model's layer above it adds the rest. Planck sees all of the way out, and what is nearer than 69 pc.
    expect(1.086 * column / av).toBeGreaterThan(.65);
    expect(1.086 * column / av).toBeLessThan(1.25);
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

it('includes shocked HI in the outer-disc cold fraction measured by Dickey et al. 2009', () => {
  const gas = buildGalaxyStructureContext(findScenario('milky_way')!.params).gas!;
  const rings = gas.tables.rings.filter(a => a.r >= 10 && a.r <= 20);
  const total = rings.reduce((s, a) => s + a.mHI, 0);
  const cold = rings.reduce((s, a) => s + a.mHI *
    a.HI.reduce((sum, w, j) => sum + w * a.cold[j]!, 0) / a.HI.length, 0);
  expect(cold / total).toBeGreaterThanOrEqual(.15);
  expect(cold / total).toBeLessThanOrEqual(.20);
});
