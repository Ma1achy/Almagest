import { describe, it, expect } from 'vitest';
import {
  solveField,
  fieldAtPoint,
  normalizedDivergenceAt,
  traceFieldLine,
  starActivityAt,
  stellarWindAt,
  buildFieldModel,
  worldBubbleOf,
  computeMoonFootprints,
  radiationBeltsOf,
  auroralOvalOf,
  airLossToWind,
  doseHandoffAtPlace,
  starSurfaceAt,
  traceStarFieldLine,
} from '../../../../../src/makers/cosmos/magnetism/face';
import { SOLAR_SYSTEM_PRESETS, solveInside, solarDistanceM } from '../../../../../src/makers/cosmos/interiors/face';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { steps, YEAR_S, filmMoment } from '../../../../../src/universe/time/clock';
import { SUN_M, AU } from '../../../../../src/universe/systems/record';

describe('Magnetic fields, winds, ovals, and stellar surfaces (src/makers/cosmos/magnetism)', () => {
  it('distinguishes Earth, Mercury, Jupiter, Uranus, Mars (crustal patches), and Venus (none) purely from physics', () => {
    const earth = solveField(SOLAR_SYSTEM_PRESETS.earth!, 0n);
    const mercury = solveField(SOLAR_SYSTEM_PRESETS.mercury!, 0n);
    const jupiter = solveField(SOLAR_SYSTEM_PRESETS.jupiter!, 0n);
    const uranus = solveField(SOLAR_SYSTEM_PRESETS.uranus!, 0n);
    const mars = solveField(SOLAR_SYSTEM_PRESETS.mars!, 0n);
    const youngMars = solveField({ ...SOLAR_SYSTEM_PRESETS.mars!, ageGyr: 0.2 }, 0n);
    const venus = solveField(SOLAR_SYSTEM_PRESETS.venus!, 0n);

    expect(earth.ok && mercury.ok && jupiter.ok && uranus.ok && mars.ok && youngMars.ok && venus.ok).toBe(true);
    if (!earth.ok || !mercury.ok || !jupiter.ok || !uranus.ok || !mars.ok || !youngMars.ok || !venus.ok) return;

    expect(earth.value.regime).toBe('dipolar-dynamo');
    expect(earth.value.surfaceEquatorialDipoleT).toBeGreaterThan(1.8e-5);
    expect(earth.value.surfaceEquatorialDipoleT).toBeLessThan(7.5e-5);

    expect(mercury.value.regime).toBe('dipolar-dynamo');
    expect(mercury.value.surfaceEquatorialDipoleT).toBeGreaterThan(6e-8);
    expect(mercury.value.surfaceEquatorialDipoleT).toBeLessThan(2e-6);
    expect(mercury.value.surfaceEquatorialDipoleT).toBeLessThan(earth.value.surfaceEquatorialDipoleT / 20);

    expect(jupiter.value.regime).toBe('dipolar-dynamo');
    expect(jupiter.value.surfaceEquatorialDipoleT).toBeGreaterThan(2e-4);
    expect(jupiter.value.surfaceEquatorialDipoleT).toBeLessThan(1e-3);

    expect(uranus.value.regime).toBe('multipolar-dynamo');
    expect((uranus.value.dipoleTiltRad * 180) / Math.PI).toBeGreaterThan(35);

    expect(mars.value.regime).toBe('crustal-patches');
    expect(mars.value.surfaceEquatorialDipoleT).toBe(0);
    expect(mars.value.surfaceMaxT).toBeGreaterThan(1e-7);
    expect(mars.value.subsurfaceDipoles.length).toBeGreaterThan(10);
    expect(youngMars.value.regime).toBe('dipolar-dynamo');

    expect(venus.value.regime).toBe('none');
    expect(venus.value.surfaceEquatorialDipoleT).toBe(0);
    expect(venus.value.surfaceMaxT).toBe(0);
    const venusSample = fieldAtPoint(venus.value, [venus.value.radiusM * 1.2, 0, 0]);
    expect(venusSample.ok && venusSample.value.magnitudeT).toBe(0);
  });

  it('maintains zero divergence (div B = 0) and closed exterior field lines across planets and stars', () => {
    const testKeys = ['earth', 'jupiter', 'uranus', 'mars', 'sun', 'neutron-star'] as const;
    const probeDirections: readonly Vector3[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.57735, 0.57735, 0.57735],
      [-0.4, 0.7, -0.5916],
    ];

    for (const key of testKeys) {
      const modelRes = solveField(SOLAR_SYSTEM_PRESETS[key]!, 0n);
      expect(modelRes.ok, key).toBe(true);
      if (!modelRes.ok) continue;
      const model = modelRes.value;

      for (const dir of probeDirections) {
        const pt: Vector3 = [dir[0] * model.radiusM * 1.35, dir[1] * model.radiusM * 1.35, dir[2] * model.radiusM * 1.35];
        const divRatio = normalizedDivergenceAt(model, pt, 'all-poles');
        expect(divRatio, `${key} div(B) at [${dir.join(',')}]`).toBeLessThan(1e-6);
      }

      if (key === 'earth' || key === 'jupiter') {
        const eqStart: Vector3 = [2.4 * model.radiusM, 0, 0];
        const line = traceFieldLine(model, eqStart);
        expect(line.ok).toBe(true);
        if (line.ok) {
          expect(line.value.topology).toBe('closed');
          expect(line.value.northFootDir).not.toBeNull();
          expect(line.value.southFootDir).not.toBeNull();
          const firstPt = line.value.pointsM[0]!;
          const lastPt = line.value.pointsM[line.value.pointsM.length - 1]!;
          expect(Math.hypot(...firstPt) / model.radiusM).toBeCloseTo(1, 3);
          expect(Math.hypot(...lastPt) / model.radiusM).toBeCloseTo(1, 3);
        }
      }

      if (key === 'mars') {
        const patch = model.subsurfaceDipoles[0]!;
        const pLen = Math.hypot(...patch.positionM);
        const abovePatch: Vector3 = [
          (patch.positionM[0] / pLen) * model.radiusM * 1.02,
          (patch.positionM[1] / pLen) * model.radiusM * 1.02,
          (patch.positionM[2] / pLen) * model.radiusM * 1.02,
        ];
        const patchLine = traceFieldLine(model, abovePatch);
        expect(patchLine.ok).toBe(true);
        if (patchLine.ok) {
          expect(patchLine.value.topology).toBe('closed');
        }
      }
    }
  });

  it('converges across levels (scalar, dipole, all-poles) in the far field and reverses polarity over chrons and stellar cycles', () => {
    const uranus = solveField(SOLAR_SYSTEM_PRESETS.uranus!, 0n);
    expect(uranus.ok).toBe(true);
    if (!uranus.ok) return;
    const nearPt: Vector3 = [25 * uranus.value.radiusM, 0, 0];
    const farPt: Vector3 = [60 * uranus.value.radiusM, 0, 0];
    const nearDip = fieldAtPoint(uranus.value, nearPt, 'dipole');
    const nearAll = fieldAtPoint(uranus.value, nearPt, 'all-poles');
    const farDip = fieldAtPoint(uranus.value, farPt, 'dipole');
    const farAll = fieldAtPoint(uranus.value, farPt, 'all-poles');
    const farScalar = fieldAtPoint(uranus.value, farPt, 'scalar');
    expect(nearDip.ok && nearAll.ok && farDip.ok && farAll.ok && farScalar.ok).toBe(true);
    if (nearDip.ok && nearAll.ok && farDip.ok && farAll.ok && farScalar.ok) {
      const nearRelDiff = Math.abs(nearAll.value.magnitudeT - nearDip.value.magnitudeT) / nearDip.value.magnitudeT;
      const farRelDiff = Math.abs(farAll.value.magnitudeT - farDip.value.magnitudeT) / farDip.value.magnitudeT;
      expect(farRelDiff).toBeLessThan(nearRelDiff * 0.5);
      expect(farRelDiff).toBeLessThan(0.025);
      expect(farScalar.value.magnitudeT).toBeGreaterThan(0);
    }

    const signsSeen = new Set<number>();
    for (let k = 0; k < 16; k++) {
      const t = steps(k * 5.5e5 * YEAR_S);
      const eAt = solveField(SOLAR_SYSTEM_PRESETS.earth!, t);
      if (eAt.ok) signsSeen.add(eAt.value.reversal.polaritySign);
    }
    expect(signsSeen.size).toBe(2);

    const sunSigns = new Set<number>();
    for (let yr = 0; yr < 26; yr += 3) {
      const t = steps(yr * YEAR_S);
      const sunProfile = solveInside(SOLAR_SYSTEM_PRESETS.sun!);
      if (sunProfile.ok) {
        sunSigns.add(starActivityAt(sunProfile.value, t).halePolarity);
      }
    }
    expect(sunSigns.size).toBe(2);
  });

  it('couples moons (Io-Jupiter), models wind gusts, bubbles, radiation belts, ovals, air loss, and stellar surface numbers', () => {
    const jupInside = solveInside(SOLAR_SYSTEM_PRESETS.jupiter!);
    const sunInside = solveInside(SOLAR_SYSTEM_PRESETS.sun!);
    expect(jupInside.ok && sunInside.ok).toBe(true);
    if (!jupInside.ok || !sunInside.ok) return;

    const windAtJup = stellarWindAt(
      {
        seed: 100,
        luminosityW: 3.828e26,
        ageGyr: 4.54,
        rotationPeriodS: 25.38 * 86400,
        radiusM: SUN_M,
      },
      [solarDistanceM('jupiter'), 0, 0],
      0n,
    );
    const jupField = buildFieldModel(jupInside.value, 0n);
    const jupBubble = worldBubbleOf(jupField, windAtJup);
    expect(jupBubble.shieldKind).toBe('magnetosphere');
    expect(jupBubble.magnetopauseRadii).toBeGreaterThan(40);

    const ioFootprints = computeMoonFootprints(jupField, jupBubble, [{
      id: 'io',
      name: 'Io',
      radiusM: 1.8216e6,
      positionM: [4.217e8, 0, 0],
      orbitalSpeedMs: 17334,
      volcanicOutgassingKgS: 1000,
      subsurfaceOcean: false,
    }]);
    expect(ioFootprints.length).toBe(1);
    expect(ioFootprints[0]!.alfvenPowerW).toBeGreaterThan(1e11);
    expect(ioFootprints[0]!.northFootDir).not.toBeNull();
    expect(ioFootprints[0]!.southFootDir).not.toBeNull();

    const jupBelts = radiationBeltsOf(jupField, jupBubble, ioFootprints);
    expect(jupBelts.present).toBe(true);
    expect(jupBelts.doseAtPointSvYr([9.4 * jupField.radiusM, 0, 0])).toBeGreaterThan(500);

    const jupOval = auroralOvalOf(jupField, windAtJup, jupBubble, 'hydrogen', ioFootprints);
    expect(jupOval.present).toBe(true);
    expect(jupOval.moonFootprints.length).toBe(1);

    const earthIn = SOLAR_SYSTEM_PRESETS.earth!;
    const earthField = solveField(earthIn, 0n);
    const unmagField = solveField({ ...earthIn, ironShare: 0 }, 0n);
    const wind1Au = stellarWindAt(
      { seed: 100, luminosityW: 3.828e26, ageGyr: 4.54, rotationPeriodS: 25.38 * 86400, radiusM: SUN_M },
      [AU, 0, 0],
      0n,
    );
    expect(earthField.ok && unmagField.ok).toBe(true);
    if (earthField.ok && unmagField.ok) {
      const bMag = worldBubbleOf(earthField.value, wind1Au, earthIn.surfacePressurePa);
      const bUnmag = worldBubbleOf(unmagField.value, wind1Au, earthIn.surfacePressurePa);
      const lossMag = airLossToWind(earthIn, earthField.value, wind1Au, bMag);
      const lossUnmag = airLossToWind(earthIn, unmagField.value, wind1Au, bUnmag);
      expect(lossMag.windSputteringKgS).toBeLessThan(lossUnmag.windSputteringKgS * 0.1);
      expect(lossMag.magneticProtectionFactor).toBeGreaterThan(1.1);

      const doseHandoff = doseHandoffAtPlace(earthField.value, wind1Au, [1, 0, 0]);
      expect(doseHandoff.dipoleSurfaceT).toBeGreaterThan(1.5e-5);
      expect(doseHandoff.windDensityCm3).toBeGreaterThan(1);
    }

    const activity = starActivityAt(sunInside.value, 0n);
    expect(activity.flareActivity).toBeGreaterThan(0);
    const surfReading = starSurfaceAt(sunInside.value, [0.8, 0.2, 0.565685], 0n);
    expect(surfReading.grain!.sizeM).toBeGreaterThan(5e5);
    expect(surfReading.grain!.sizeM).toBeLessThan(3e6);
    expect(surfReading.photospherePressurePa).toBeGreaterThan(2e3);
    expect(surfReading.horizontalFieldG).toBeGreaterThanOrEqual(0);

    const spiralLine = traceStarFieldLine(sunInside.value, [0.2 * SUN_M, 0, 0.99 * SUN_M], 0n, 0.5 * AU);
    expect(spiralLine.ok).toBe(true);
    if (spiralLine.ok) {
      expect(spiralLine.value.apexRadiusM).toBeGreaterThan(20 * SUN_M);
    }
  });

  it('is bit-for-bit invariant to frame rate (30 vs 240 fps), evaluation order, and direct clock jumps', () => {
    const earthProfile = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    const sunProfile = solveInside(SOLAR_SYSTEM_PRESETS.sun!);
    expect(earthProfile.ok && sunProfile.ok).toBe(true);
    if (!earthProfile.ok || !sunProfile.ok) return;

    const t30 = filmMoment(0n, 30 * 12, 1 / 30, 3600);
    const t240 = filmMoment(0n, 240 * 12, 1 / 240, 3600);
    const tJump = steps(12 * 3600);
    expect(t30).toBe(t240);
    expect(t30).toBe(tJump);

    const moments = [0n, steps(900), steps(86400 * 14), steps(-86400 * 365)];
    const forward = moments.map(m => ({
      e: fieldAtPoint(buildFieldModel(earthProfile.value, m), [1.5e7, 2e6, -4e6]),
      s: starSurfaceAt(sunProfile.value, [0.6, 0.8, 0], m),
    }));
    const reversed = [...moments].reverse().map(m => ({
      e: fieldAtPoint(buildFieldModel(earthProfile.value, m), [1.5e7, 2e6, -4e6]),
      s: starSurfaceAt(sunProfile.value, [0.6, 0.8, 0], m),
    })).reverse();
    expect(reversed).toEqual(forward);
  });
});
