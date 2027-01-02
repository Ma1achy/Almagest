import { discScaleInAnnulusKpc, projectedBulgeHalfLightKpc, thinDiscHeightKpc } from './stellar-sizes';
import { componentSamples } from '../scene/stellar/samples';
import { stellarComponentModel } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { describe, expect, it } from 'vitest';
import { SCENE_RD } from '../../../../../../src/core/physics/dynamics/units';
import { defaultCamera, projectPoint3DToScreen, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { stellarBudget } from '../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { findScenario, withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { DEG, LMC, M31, M33, M51, M106, NGC4565, REAL_GALAXIES, THIN_HZ_PER_THICK, type MeasuredGalaxy } from '../../../../../../src/makers/cosmos/galaxy/catalogue/real-galaxies';
import { INEXPRESSIBLE, discOrientation, skyOffsetArcsec } from '../../../../../../src/makers/cosmos/galaxy/catalogue/observations';
import { galaxyScale } from '../../../../../../src/makers/cosmos/galaxy/scene/units';
import { buildGalaxyStructureContext, spiralArmAngleAtR } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emittedObservables, engineGas, engineSfr } from '../../../../../../tools/build/real-galaxies/observables';

// source: cited papers in src/makers/cosmos/galaxy/catalogue/real-galaxies.ts
const INPUTS: Record<string, Partial<MeasuredGalaxy>> = {
  real_m31: {
    distanceMpc: 0.785, inclinationDeg: 77, recedingPaDeg: 38, nearSidePaDeg: 308,
    stellarMassMsun: 10.3e10, bulgeMassFraction: 0.30, bulgeSersicN: 2.2, bulgeReKpc: 1.0,
    discScaleLengthKpc: 5.3, discScaleHeightKpc: 1.1, haloLightFraction: 0.04, arms: 2, pitchDeg: 8,
    ringsKpc: [5.6, 10, 15.1], sfrMsunPerYr: 0.4, sfrRangeMsunPerYr: [0.25, 0.7], dustMassMsun: 5.4e7,
    metallicityGradientDexPerKpc: -0.020, hiExtentKpc: 38, warpOnsetKpc: 25,
  },
  real_m33: {
    distanceMpc: 0.84, inclinationDeg: 54, recedingPaDeg: 202, stellarMassMsun: 4.8e9, discScaleLengthKpc: 1.8,
    sfrMsunPerYr: 0.45, hydrogenMassMsun: 1.83e9, hiExtentKpc: 23, warpOnsetKpc: 8, bar: null,
  },
  real_lmc: {
    distanceMpc: 0.04959, inclinationDeg: 34.7, recedingPaDeg: 122.5, nearSidePaDeg: 32.5, stellarMassMsun: 2.7e9,
    discScaleLengthKpc: 1.4, sfrMsunPerYr: 0.2, arms: 1,
  },
  real_ngc4565: {
    distanceMpc: 11.9, inclinationDeg: 87.25, recedingPaDeg: 314, nearSidePaDeg: 44,
    catalogueNumber: 4565, totalBMag: 10.42, bMinusV: 0.84, bulgeSersicN: 2.12,
    bulgeMassFraction: 0.47 / 1.47, boxyPeanutShare: 1 - 0.06 / (0.47 / 1.47),
    discScaleLengthKpc: 102 * (11900 * (Math.PI / 180 / 3600)),
    stellarMassMsun: 1.025e11 * (11.9 / 12.0781322) ** 2,
    dustMassMsun: 1.209e8 * (11.9 / 12.0781322) ** 2, sfrMsunPerYr: 0.9208 * (11.9 / 12.0781322) ** 2,
  },
  real_m106: {
    distanceMpc: 7.6, inclinationDeg: 67.2, recedingPaDeg: 330, nearSidePaDeg: 240,
    catalogueNumber: 4258, totalBMag: 9.10, bMinusV: 0.69, bulgeSersicN: 2.91,
    bulgeMassFraction: 0.09, arms: 2, pitchDeg: 13.2, barClass: 'weak',
    discScaleLengthKpc: 87.6 * (7600 * (Math.PI / 180 / 3600)),
    stellarMassMsun: 5.709e10 * (7.6 / 7.620789565) ** 2,
    dustMassMsun: 7.534e7 * (7.6 / 7.620789565) ** 2, sfrMsunPerYr: 1.043 * (7.6 / 7.620789565) ** 2,
  },
  real_m51: {
    distanceMpc: 8.58, inclinationDeg: 22, recedingPaDeg: 173, discScaleLengthKpc: 2.8 * 8.58 / 8.0, arms: 2,
  },
};

const LOCKED: Record<string, { pitchDeg: number; hiMassMsun: number; hiRadiusKpc: number }> = {
  real_m31: { pitchDeg: 8.71, hiMassMsun: 2.81e10, hiRadiusKpc: 45.5 },
  real_m33: { pitchDeg: 30.0, hiMassMsun: 4.16e9, hiRadiusKpc: 17.3 },
  real_lmc: { pitchDeg: 25.0, hiMassMsun: 1.88e9, hiRadiusKpc: 11.6 },
  real_ngc4565: { pitchDeg: 15, hiMassMsun: 2.24e10, hiRadiusKpc: 40.51 },
  real_m106: { pitchDeg: 13.2, hiMassMsun: 7.36e9, hiRadiusKpc: 23.07 },
  real_m51: { pitchDeg: 20.0, hiMassMsun: 1.21e10, hiRadiusKpc: 29.7 },
};

function stellarModel(id: string) {
  return stellarComponentModel(buildGalaxyStructureContext(withGenerator(findScenario(id).params, 'measured')));
}

const emitted = new Map<string, ReturnType<typeof emittedObservables>>();
const observe = (id: string) => {
  if (!emitted.has(id)) {
    const model = stellarModel(id);
    emitted.set(id, emittedObservables(model, component => componentSamples(model, component, model.ctx.params.nStellar)));
  }
  return emitted.get(id)!;
};

it('recovers the scale of an exponential disc and half-light radius of a spherical Sérsic bulge', () => {
  const params = { ...PRESETS.spiral, bar: 0, arms: 0, ring: 0, outerRing: 0, nuclearRing: 0, lopsidedM1: 0,
    bulge: .35, bulgeSize: .5, bulgeFlat: 1, sersicN: 2, coreBreak: 0, bpPseudobulge: 0, prolate: false, isophoteTwistDeg: 0 };
  const model = { ...stellarComponentModel(buildGalaxyStructureContext(params)), thickLight: 0 };
  const observed = emittedObservables(model, component => componentSamples(model, component, 8192));
  const { kpcPerUnit } = model.ctx.units;
  const discScaleLengthKpc = .92 * SCENE_RD * kpcPerUnit;
  // source: Freeman 1970, projected enclosed light of an exponential disc.
  const fractionInside = (rKpc: number) => {
    const r = rKpc / discScaleLengthKpc;
    return 1 - (1 + r) * Math.exp(-r);
  };
  expect(fractionInside(observed.discR25R75[0])).toBeCloseTo(.25, 2);
  expect(fractionInside(observed.discR25R75[1])).toBeCloseTo(.75, 2);
  expect(observed.discScaleLengthKpc / discScaleLengthKpc).toBeCloseTo(1, 2);
  expect(observed.bulgeHalfLightKpc / (params.bulgeSize * kpcPerUnit)).toBeCloseTo(1, 2);
});

it('keeps the M31 bulge radius within its published measurement', () => {
  // source: Courteau et al. 2011, 1.0 ± 0.2 kpc at 3.6 µm.
  expect(Math.abs(projectedBulgeHalfLightKpc(stellarModel(M31.id), M31) - M31.bulgeReKpc)).toBeLessThan(.2);
});

it('measures the M31 thin-disc scale height inside the unwarped disc', () => {
  // source: Collins et al. 2011, thin disc 1.1 ± 0.2 kpc. Corbelli et al. 2010, 25 kpc warp onset.
  const measuredKpc = thinDiscHeightKpc(stellarModel(M31.id), M31.warpOnsetKpc!);
  expect(Math.abs(measuredKpc - M31.discScaleHeightKpc)).toBeLessThan(.2);
});

it.each([M31, M33, LMC, M51, NGC4565, M106])('fits the $id stellar disc apart from bar and rings', galaxy => {
  const model = stellarModel(galaxy.id);
  const r25Kpc = model.ctx.gas!.tables.profiles.r25;
  // source: Leroy et al. 2008, 3.6 μm exponential disc outside the central region.
  const ordinaryAnnulusKpc = [.2 * r25Kpc, .8 * r25Kpc] as const;
  // source: van der Marel 2001, deprojected near-IR disc outside the central bar.
  const lmcAnnulusKpc = [2, 8].map(degrees => galaxy.distanceMpc * 1000 * Math.tan(degrees * DEG));
  const annulusKpc = galaxy === LMC ? lmcAnnulusKpc : ordinaryAnnulusKpc;
  const fittedKpc = discScaleInAnnulusKpc(model, annulusKpc[0]!, annulusKpc[1]!);
  if (galaxy === LMC) {
    // source: van der Marel 2001, 1.3–1.5 kpc across the near-IR tracers.
    expect(fittedKpc).toBeGreaterThanOrEqual(1.3);
    expect(fittedKpc).toBeLessThanOrEqual(1.5);
    return;
  }
  // source: Courteau et al. 2011 and Verley et al. 2009 give disc-scale uncertainties.
  const allowedKpc = galaxy === M31 ? .5 : galaxy === M33 ? .1 : .25 * galaxy.discScaleLengthKpc;
  expect(Math.abs(fittedKpc - galaxy.discScaleLengthKpc), `disc scale ${fittedKpc} kpc`).toBeLessThan(allowedKpc);
});

it('compares the projected M106 bulge to the fitted Saglia et al. component', () => {
  const fittedKpc = projectedBulgeHalfLightKpc(stellarModel(M106.id), M106);
  expect(Math.abs(fittedKpc / M106.bulgeReKpc - 1)).toBeLessThan(.25);
});

it('keeps the M33 central component within an order of magnitude of its estimate', () => {
  // source: ESTIMATE, the source record gives 0.3 kpc for an unresolved central component.
  const fittedKpc = projectedBulgeHalfLightKpc(stellarModel(M33.id), M33);
  expect(Math.abs(Math.log10(fittedKpc / M33.bulgeReKpc))).toBeLessThan(1);
});

function sky(id: string, x: number, y: number, z = 0) {
  const s = findScenario(id);
  const cam = { ...defaultCamera(800, 800), ...s.camera, mode: 'orbit' as const, orbitDistance: 1e4,
    panGal: [0, 0, 0] as [number, number, number] } as CameraState;
  const p = projectPoint3DToScreen(cam, x, y, z)!;
  return { east: 400 - p[0], north: 400 - p[1], depth: p[2] };
}
const pa = (v: { east: number; north: number }) => ((Math.atan2(v.east, v.north) * 180 / Math.PI) % 360 + 360) % 360;
const axisDiff = (a: number, b: number) => Math.abs(((a - b) % 180 + 270) % 180 - 90);

describe.each(REAL_GALAXIES.map(g => [g.id, g] as const))('%s', (id, g) => {
  const s = findScenario(id);
  const p = withGenerator(s.params, 'measured');
  const kpc = galaxyScale(p);

  it('is registered under its own id with the measured inputs', () => {
    expect(s.id).toBe(id);
    expect(g).toMatchObject(INPUTS[id]!);
    expect(INEXPRESSIBLE[id]!.length).toBeGreaterThan(0);
    expect(s.obsPatch).toMatchObject({ distanceMpc: g.distanceMpc, redshiftZ: 0 });
  });

  it('converts the measured structure to scene units', () => {
    expect(kpc * 0.55).toBeCloseTo(g.discScaleLengthKpc, 9);
    const budget = stellarBudget(p);
    expect(budget.stellarMass / g.stellarMassMsun).toBeCloseTo(1, 6);
    expect(budget.bulgeFraction).toBeCloseTo(g.bulgeMassFraction, 9);
    expect(p.bulgeSize * kpc).toBeCloseTo(g.bulgeReKpc, 9);
    expect(p.bpPseudobulge).toBe(g.boxyPeanutShare);
    expect(p.sersicN).toBe(g.bulgeSersicN);
    expect(p.thick * kpc * THIN_HZ_PER_THICK).toBeCloseTo(g.discScaleHeightKpc, 9);
    expect(p.arms).toBe(g.arms);
    if (g.bar) expect(p.barLen * kpc).toBeCloseTo(g.bar.halfLengthKpc, 9);
    expect(s.camera.inclDeg).toBe(g.inclinationDeg);
  });

  it('places the major axis, near side and receding side on the sky as measured', () => {
    const major = sky(id, 1, 0);
    expect(axisDiff(pa(major), g.recedingPaDeg)).toBeLessThan(1e-4);
    const near = sky(id, 0, 1);
    expect(near.depth).toBeLessThan(sky(id, 0, -1).depth);
    expect(Math.abs(((pa(near) - g.nearSidePaDeg) % 360 + 540) % 360 - 180)).toBeLessThan(1e-4);
    const w = p.winding ?? 1;
    const end = sky(id, w, 0), ahead = sky(id, w, -1e-3 * w * w);
    expect(ahead.depth).toBeGreaterThan(end.depth);
    expect(Math.abs(((pa(end) - g.recedingPaDeg) % 360 + 540) % 360 - 180)).toBeLessThan(1e-4);
    expect(discOrientation(g).winding).toBe(w);
    const ctx = buildGalaxyStructureContext(p);
    expect(-w * (spiralArmAngleAtR(ctx, 0, 2.4) - spiralArmAngleAtR(ctx, 0, 1.6))).toBeLessThan(0);
  });

  it.runIf(g.bar)('emits the bar along the measured sky position angle', () => {
    const bar = observe(id).barAxisDeg;
    expect(bar).not.toBeNull();
    const angleRad = bar! * Math.PI / 180;
    expect(axisDiff(pa(sky(id, Math.cos(angleRad), Math.sin(angleRad))), g.bar!.skyPaDeg)).toBeLessThan(6);
  });

  it('reproduces the measured pitch, SFR and dust mass through the engine', () => {
    const gas = engineGas(p);
    expect(Math.abs(gas.pitchDeg - g.pitchDeg)).toBeLessThan(1);
    const sfr = engineSfr(p);
    expect(sfr).toBeGreaterThanOrEqual(g.sfrRangeMsunPerYr[0]);
    expect(sfr).toBeLessThanOrEqual(g.sfrRangeMsunPerYr[1]);
    expect(sfr / g.sfrMsunPerYr).toBeCloseTo(1, 2);
    if (g.dustMassMsun !== null) expect(Math.abs(gas.dustMassMsun / g.dustMassMsun - 1)).toBeLessThan(.01);
  });

  it('emits the assigned bulge and halo fractions', () => {
    const o = observe(id);
    expect(o.bulgeLightFraction / g.bulgeMassFraction).toBeGreaterThan(.33);
    expect(o.bulgeLightFraction / g.bulgeMassFraction).toBeLessThan(1.6);
    expect(Math.abs(o.haloLightFraction - g.haloLightFraction)).toBeLessThan(.02);
  });

  it('locks the gas the engine derives, which the inputs cannot set', () => {
    const gas = engineGas(p), lock = LOCKED[id]!;
    expect(gas.pitchDeg / lock.pitchDeg).toBeCloseTo(1, 2);
    expect(gas.mHI / lock.hiMassMsun).toBeCloseTo(1, 1);
    expect(gas.hiRadiusKpc / lock.hiRadiusKpc).toBeCloseTo(1, 1);
  });
});

describe('real galaxies', () => {
  it('puts M32 and M110 where SIMBAD has them relative to M31', () => {
    const [m32, m110] = M31.satellites.map(s => skyOffsetArcsec(M31, s.raDeg, s.decDeg));
    expect(Math.hypot(...m32!) / 60).toBeCloseTo(24.2, 0);
    expect(Math.hypot(...m110!) / 60).toBeCloseTo(36.5, 0);
    expect(m110![0]).toBeLessThan(0);
    expect(m110![1]).toBeGreaterThan(0);
  });

  it.each([
    [NGC4565, 'NGC 4562', -622, -494],
    [M106, 'NGC 4248', -684, 381],
  ] as const)('locates the companion of $id in the reference field', (g, name, east, north) => {
    const satellite = g.satellites.find(s => s.name === name)!;
    const [x, y] = skyOffsetArcsec(g, satellite.raDeg, satellite.decDeg);
    expect(x).toBeCloseTo(east, 0);
    expect(y).toBeCloseTo(north, 0);
  });
});
