import { describe, expect, it } from 'vitest';
import { defaultCamera, projectPoint3DToScreen, type CameraState } from '../../src/rosse-core/camera';
import { stellarBudget } from '../../src/photometric/physics/galaxy-model';
import { findScenario } from '../../src/photometric/presets';
import {
  INEXPRESSIBLE, M31, M106, NGC4565, REAL_GALAXIES, THIN_HZ_PER_THICK, discOrientation, skyOffsetArcsec, type MeasuredGalaxy,
} from '../../src/photometric/real-galaxies';
import { galaxyScale } from '../../src/photometric/scene/units';
import { buildGalaxyStructureContext, spiralArmAngleAtR } from '../../src/photometric/subsystems/galaxy-field';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';
import { emittedObservables, engineGas, engineSfr } from '../../tools/real-galaxies/observables';

// Measured inputs, copied from the cited papers in real-galaxies.ts. A change
// here must come with a new citation there.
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
  real_m81: {
    distanceMpc: 3.6, inclinationDeg: 59, recedingPaDeg: 330.2, discScaleLengthKpc: 2.7, sfrMsunPerYr: 1.06,
    hydrogenMassMsun: 3.64e9, bulgeReKpc: 1.678 * 0.25,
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

// Engine observables at the commit that introduced each preset. The
// tolerance column is how far a later round may move them before this test
// asks for a deliberate update. `measured` gives the literature value each
// observable should approach; the gap is reported, not hidden.
// TODO(real-galaxies): tighten as the model gains the missing physics.
const LOCKED: Record<string, {
  discScaleLengthKpc: number; bulgeLightFraction: number; bulgeHalfLightKpc: number; discMeanAbsZKpc: number;
  pitchDeg: number; hiMassMsun: number; hiRadiusKpc: number;
}> = {
  real_m31: {
    discScaleLengthKpc: 4.28, bulgeLightFraction: 0.196, bulgeHalfLightKpc: 0.73, discMeanAbsZKpc: 1.42,
    pitchDeg: 8.71, hiMassMsun: 2.81e10, hiRadiusKpc: 45.5,
  },
  real_m33: {
    discScaleLengthKpc: 1.77, bulgeLightFraction: 0.011, bulgeHalfLightKpc: 0.221, discMeanAbsZKpc: 0.317,
    pitchDeg: 30.0, hiMassMsun: 4.16e9, hiRadiusKpc: 17.3,
  },
  real_lmc: {
    discScaleLengthKpc: 0.962, bulgeLightFraction: 0.011, bulgeHalfLightKpc: 0.163, discMeanAbsZKpc: 0.676,
    pitchDeg: 25.0, hiMassMsun: 1.88e9, hiRadiusKpc: 11.6,
  },
  real_m81: {
    discScaleLengthKpc: 2.49, bulgeLightFraction: 0.095, bulgeHalfLightKpc: 0.257, discMeanAbsZKpc: 0.382,
    pitchDeg: 14.0, hiMassMsun: 1.14e10, hiRadiusKpc: 28.75,
  },
  real_ngc4565: {
    discScaleLengthKpc: 4.90, bulgeLightFraction: 0.210, bulgeHalfLightKpc: 0.797, discMeanAbsZKpc: 0.611,
    pitchDeg: 15, hiMassMsun: 2.24e10, hiRadiusKpc: 40.51,
  },
  real_m106: {
    discScaleLengthKpc: 2.66, bulgeLightFraction: 0.053, bulgeHalfLightKpc: 0.400, discMeanAbsZKpc: 0.408,
    pitchDeg: 13.2, hiMassMsun: 7.36e9, hiRadiusKpc: 23.07,
  },
  real_m51: {
    discScaleLengthKpc: 2.66, bulgeLightFraction: 0.057, bulgeHalfLightKpc: 0.409, discMeanAbsZKpc: 0.407,
    pitchDeg: 20.0, hiMassMsun: 1.21e10, hiRadiusKpc: 29.7,
  },
};

const emitted = new Map<string, ReturnType<typeof emittedObservables>>();
const observe = (id: string) => {
  if (!emitted.has(id)) emitted.set(id, emittedObservables(findScenario(id).params));
  return emitted.get(id)!;
};

/** Sky offset (east, north) in px of a disc point for the preset camera. */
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
  const p = s.params;
  const kpc = galaxyScale(p);

  it('is registered under its own id with the measured inputs', () => {
    expect(s.id).toBe(id);
    expect(g).toMatchObject(INPUTS[id]!);
    expect(INEXPRESSIBLE[id]!.length).toBeGreaterThan(0);
    // The observer sits at the measured distance with no redshift.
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
    // Near side: the +y half is closer to the camera and lies at the measured PA.
    const near = sky(id, 0, 1);
    expect(near.depth).toBeLessThan(sky(id, 0, -1).depth);
    expect(Math.abs(((pa(near) - g.nearSidePaDeg) % 360 + 540) % 360 - 180)).toBeLessThan(1e-4);
    // The emitter spins about -winding z, so a disc point r moves along
    // (-w z) x r = w (y, -x). The (w, 0) end moves away from the camera.
    const w = p.winding ?? 1;
    const end = sky(id, w, 0), ahead = sky(id, w, -1e-3 * w * w);
    expect(ahead.depth).toBeGreaterThan(end.depth);
    expect(Math.abs(((pa(end) - g.recedingPaDeg) % 360 + 540) % 360 - 180)).toBeLessThan(1e-4);
    expect(discOrientation(g).winding).toBe(w);
    // Arms trail: their azimuth falls behind the spin with radius.
    const ctx = buildGalaxyStructureContext(p);
    expect(-w * (spiralArmAngleAtR(ctx, 0, 2.4) - spiralArmAngleAtR(ctx, 0, 1.6))).toBeLessThan(0);
  });

  it.runIf(g.bar)('emits the bar along the measured sky position angle', () => {
    const bar = observe(id).barAxisDeg!;
    const t = bar * Math.PI / 180;
    expect(axisDiff(pa(sky(id, Math.cos(t), Math.sin(t))), g.bar!.skyPaDeg)).toBeLessThan(6);
  });

  it('reproduces the measured pitch, SFR and dust mass through the engine', () => {
    const gas = engineGas(p);
    expect(Math.abs(gas.pitchDeg - g.pitchDeg)).toBeLessThan(1);
    const sfr = engineSfr(p);
    expect(sfr).toBeGreaterThanOrEqual(g.sfrRangeMsunPerYr[0]);
    expect(sfr).toBeLessThanOrEqual(g.sfrRangeMsunPerYr[1]);
    expect(sfr / g.sfrMsunPerYr).toBeCloseTo(1, 2);
    if (g.dustMassMsun !== null) expect(gas.dustMassMsun / g.dustMassMsun).toBeCloseTo(1, 2);
  });

  it('emits the measured disc, bulge and halo within the stated tolerances', () => {
    const o = observe(id), lock = LOCKED[id]!;
    // Disc light scale length within 35 % of the measurement (a strong
    // bar pulls the LMC's light in by 31 %; M31 is 19 % short).
    expect(Math.abs(o.discScaleLengthKpc / g.discScaleLengthKpc - 1)).toBeLessThan(.35);
    // Bulge r-band light share within a factor 2 below and 1.6 above the
    // bulge mass share (the old bulge has a higher M/L than the disc).
    expect(o.bulgeLightFraction / g.bulgeMassFraction).toBeGreaterThan(.5);
    expect(o.bulgeLightFraction / g.bulgeMassFraction).toBeLessThan(1.6);
    expect(Math.abs(o.haloLightFraction - g.haloLightFraction)).toBeLessThan(.02);
    // Locks.
    expect(o.discScaleLengthKpc / lock.discScaleLengthKpc).toBeCloseTo(1, 1);
    expect(o.bulgeLightFraction - lock.bulgeLightFraction).toBeCloseTo(0, 1);
    expect(o.bulgeHalfLightKpc / lock.bulgeHalfLightKpc).toBeCloseTo(1, 1);
    expect(o.discMeanAbsZKpc / lock.discMeanAbsZKpc).toBeCloseTo(1, 1);
  });

  it('locks the gas the engine derives, which the inputs cannot set', () => {
    const gas = engineGas(p), lock = LOCKED[id]!;
    expect(gas.pitchDeg / lock.pitchDeg).toBeCloseTo(1, 2);
    // TODO(real-galaxies): the engine re-derives the HI mass from the optical
    // size; these locks record the gap to the measured hydrogen mass.
    expect(gas.mHI / lock.hiMassMsun).toBeCloseTo(1, 1);
    expect(gas.hiRadiusKpc / lock.hiRadiusKpc).toBeCloseTo(1, 1);
  });
});

describe('real galaxies', () => {
  it('puts M32 and M110 where SIMBAD has them relative to M31', () => {
    const [m32, m110] = M31.satellites.map(s => skyOffsetArcsec(M31, s.raDeg, s.decDeg));
    // M32 24' south, M110 36' north-west.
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

  it('returns the default distance when another scenario follows a real galaxy', () => {
    const session: RendererSession = Object.assign(Object.create(RendererSession.prototype),
      defaultSessionState(640, 480, 'spiral'), { activeScenario: findScenario('spiral'), scenarioSky: {}, qualityTier: 'desktop_96k' });
    const initial = { ...defaultSessionState(640, 480, 'spiral').obs };
    session.applyPreset('real_m31');
    expect(session.obs.distanceMpc).toBe(M31.distanceMpc);
    expect(session.obs.redshiftZ).toBe(0);
    session.applyPreset('spiral');
    expect(session.obs.redshiftZ).toBe(initial.redshiftZ);
    expect(session.obs.distanceMpc).toBe(initial.distanceMpc);
  });
});
