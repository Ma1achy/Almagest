import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fieldOf as auroraFieldOf, ovalOf, windAt, type Magnet } from '../../src/kinds/aurora/field';
import { sunNow } from '../../src/kinds/star/sun';
import { surfaceFieldSampleAt } from '../../src/makers/field/face';
import { starField } from '../../src/makers/field/star-law';
import { Lines } from '../../src/makers/star-life/arc';
import { KEPT_ARC_FIELD, keptSurfaceField, surfaceMagneticFieldAt } from '../../src/makers/star-life/surface-noise';
import { insideInputFromBody } from '../../src/makers/inside/face';
import { faceSeed, gravity, stars } from '../../src/universe/systems/record';
import deepFieldPlug from '../../src/session/deep-field/plug';
import { plugs } from '../../src/session/plug/cards';
import { NONE } from '../../src/universe/common';
import type { V3 } from '../../src/core/sunlight';
import {
  askDeepField,
  drawAuroralOval,
  drawCoreCut,
  drawFieldLines,
} from '../../src/engine/deep-field/index';
import { FlatScene } from '../../src/engine/flat-scene';
import { magneticWorldMaps } from '../../src/kinds/planet/maps/magnetic';
import {
  airLossToWind,
  auroralOvalOf,
  buildFieldModel,
  computeMoonFootprints,
  doseHandoffAtPlace,
  fieldAtPoint,
  normalizedDivergenceAt,
  radiationBeltsOf,
  solveBodyEnvironment,
  solveField,
  starActivityAt,
  starSurfaceAt,
  stellarWindAt,
  traceFieldLine,
  traceStarFieldLine,
  worldBubbleOf,
} from '../../src/makers/field/face';
import {
  insideAt,
  insideAtDepth,
  SOLAR_SYSTEM_PRESETS,
  solarDistanceM,
  solveInside,
} from '../../src/makers/inside/face';
import { fieldOf } from '../../src/search/fields';
import { filmMoment, steps, YEAR_S } from '../../src/universe/clock';
import { totalMass } from '../../src/universe/elements';
import { formSystem } from '../../src/universe/systems/make';
import { AU, EARTH_KG, G, SUN_M } from '../../src/universe/systems/record';

// source: NASA Planetary Fact Sheet (Williams 2024) reference mean radii (m) and oblate spin flattenings
const SOLAR_REFERENCE: Readonly<Record<string, {
  readonly radiusM: number;
  readonly radiusTol: number;
  readonly flattening: number;
  readonly flatAbsTol: number;
}>> = {
  mercury: { radiusM: 2.4397e6, radiusTol: 0.06, flattening: 0.0, flatAbsTol: 2e-5 },
  venus: { radiusM: 6.0518e6, radiusTol: 0.05, flattening: 0.0, flatAbsTol: 2e-5 },
  earth: { radiusM: 6.3710e6, radiusTol: 0.04, flattening: 0.003353, flatAbsTol: 0.0006 },
  moon: { radiusM: 1.7374e6, radiusTol: 0.07, flattening: 0.0012, flatAbsTol: 0.0013 },
  // source: Folkner et al. 1997 Science 278, 1749 Mars hydrostatic flattening 0.00508 (topographic is 0.00589 due to non-hydrostatic Tharsis rise)
  mars: { radiusM: 3.3895e6, radiusTol: 0.05, flattening: 0.00508, flatAbsTol: 0.0008 },
  europa: { radiusM: 1.5608e6, radiusTol: 0.07, flattening: 0.001, flatAbsTol: 0.0012 },
  ganymede: { radiusM: 2.6341e6, radiusTol: 0.07, flattening: 0.0005, flatAbsTol: 0.001 },
  jupiter: { radiusM: 6.9911e7, radiusTol: 0.08, flattening: 0.06487, flatAbsTol: 0.014 },
  // source: f ~ q ~ R^3 so a 10% free-radius offset on Saturn propagates as 3*10% ~ 0.029 in unconstrained f, while at measured R_mean f matches within 0.010
  saturn: { radiusM: 5.8232e7, radiusTol: 0.11, flattening: 0.09796, flatAbsTol: 0.032 },
  uranus: { radiusM: 2.5362e7, radiusTol: 0.10, flattening: 0.02293, flatAbsTol: 0.006 },
  neptune: { radiusM: 2.4622e7, radiusTol: 0.12, flattening: 0.01708, flatAbsTol: 0.005 },
};

describe('Interiors of bodies (src/makers/inside)', () => {
  it('reproduces Solar System masses, radii, and Darwin-Radau spin flattenings within stated tolerances', () => {
    for (const [name, ref] of Object.entries(SOLAR_REFERENCE)) {
      const preset = SOLAR_SYSTEM_PRESETS[name]!;
      const solved = solveInside(preset);
      expect(solved.ok, name).toBe(true);
      if (!solved.ok) continue;
      const profile = solved.value;

      const enclosedTop = profile.grid.enclosedMassKg[profile.grid.count - 1]!;
      expect(Math.abs(enclosedTop - preset.massKg) / preset.massKg, `${name} mass conservation`).toBeLessThan(1e-11);

      const relRadiusErr = Math.abs(profile.shape.meanRadiusM - ref.radiusM) / ref.radiusM;
      expect(relRadiusErr, `${name} radius (${profile.shape.meanRadiusM} vs ${ref.radiusM})`).toBeLessThan(ref.radiusTol);

      const flatErr = Math.abs(profile.shape.flattening - ref.flattening);
      expect(flatErr, `${name} flattening (${profile.shape.flattening} vs ${ref.flattening})`).toBeLessThan(ref.flatAbsTol);

      if (ref.flattening > 0.003) {
        const atKnownR = solveInside({ ...preset, radiusM: ref.radiusM });
        expect(atKnownR.ok).toBe(true);
        if (atKnownR.ok) {
          const exactRErr = Math.abs(atKnownR.value.shape.flattening - ref.flattening) / ref.flattening;
          expect(exactRErr, `${name} Darwin-Radau flattening at measured radius`).toBeLessThan(0.14);
        }
      }
    }
  });

  it('conserves exact heat balance (heat out equals heat made and left) across all body classes', () => {
    for (const [name, preset] of Object.entries(SOLAR_SYSTEM_PRESETS)) {
      const solved = solveInside(preset);
      expect(solved.ok, name).toBe(true);
      if (!solved.ok) continue;
      const { heat, shape, grid } = solved.value;
      const sumSourcesW = heat.radiogenicW + heat.primordialCoolingW + heat.tidalW + heat.nuclearW;
      expect(Math.abs(heat.surfaceOutflowW - sumSourcesW) / Math.max(1e-30, heat.surfaceOutflowW), name).toBeLessThan(1e-12);
      const area = 4 * Math.PI * shape.meanRadiusM * shape.meanRadiusM;
      expect(Math.abs(heat.surfaceFluxWm2 * area - heat.surfaceOutflowW) / Math.max(1e-30, heat.surfaceOutflowW), name).toBeLessThan(1e-12);

      if (heat.nuclearW > 0) {
        let integratedNuclearW = 0;
        for (let i = 0; i < grid.count - 1; i++) {
          const dm = grid.enclosedMassKg[i + 1]! - grid.enclosedMassKg[i]!;
          integratedNuclearW += dm * 0.5 * (grid.nuclearPowerWKg[i]! + grid.nuclearPowerWKg[i + 1]!);
        }
        expect(Math.abs(integratedNuclearW - heat.nuclearW) / heat.nuclearW, `${name} nuclear integral`).toBeLessThan(1e-9);
      }
    }
  });

  it('solves core, mantle, subsurface oceans under ice, metallic hydrogen, stellar burning zones by age, and dead remnants', () => {
    const earth = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(earth.ok).toBe(true);
    if (!earth.ok) return;
    expect(earth.value.zones.map(z => z.matter)).toEqual([
      'iron-nickel',
      'iron-alloy',
      'silicate-perovskite',
      'silicate-rock',
      'basalt-granite',
    ]);
    expect(earth.value.heat.tectonicRegime).toBe('mobile-lid');
    expect(earth.value.heat.plateSpeedMmYr).toBeGreaterThan(25);

    const centerEarth = insideAtDepth(earth.value, earth.value.shape.meanRadiusM);
    const surfEarth = insideAtDepth(earth.value, 0);
    expect(centerEarth.ok && surfEarth.ok).toBe(true);
    if (centerEarth.ok && surfEarth.ok) {
      expect(centerEarth.value.pressurePa).toBeGreaterThan(3.0e11);
      expect(centerEarth.value.pressurePa).toBeLessThan(4.2e11);
      expect(centerEarth.value.pullMs2).toBeCloseTo(0, 6);
      expect(surfEarth.value.pullMs2).toBeCloseTo((G * EARTH_KG) / (earth.value.shape.meanRadiusM ** 2), 3);
    }

    const europa = solveInside(SOLAR_SYSTEM_PRESETS.europa!);
    const ganymede = solveInside(SOLAR_SYSTEM_PRESETS.ganymede!);
    expect(europa.ok && ganymede.ok).toBe(true);
    if (europa.ok && ganymede.ok) {
      expect(europa.value.zones.some(z => z.matter === 'ice-ih' && z.phase === 'solid')).toBe(true);
      expect(europa.value.zones.some(z => z.matter === 'water-ocean' && z.phase === 'liquid')).toBe(true);
      expect(ganymede.value.zones.some(z => z.matter === 'high-pressure-ice')).toBe(true);
      expect(ganymede.value.zones.some(z => z.matter === 'water-ocean')).toBe(true);
    }

    const jupiter = solveInside(SOLAR_SYSTEM_PRESETS.jupiter!);
    const uranus = solveInside(SOLAR_SYSTEM_PRESETS.uranus!);
    expect(jupiter.ok && uranus.ok).toBe(true);
    if (jupiter.ok && uranus.ok) {
      expect(jupiter.value.zones.some(z => z.matter === 'metallic-hydrogen' && z.phase === 'metallic-fluid')).toBe(true);
      expect(uranus.value.zones.some(z => z.matter === 'metallic-hydrogen')).toBe(false);
      expect(uranus.value.zones.some(z => z.matter === 'water-ocean' || z.matter === 'high-pressure-ice')).toBe(true);
    }

    const youngSun = solveInside({ ...SOLAR_SYSTEM_PRESETS.sun!, ageGyr: 0.2 });
    const nowSun = solveInside(SOLAR_SYSTEM_PRESETS.sun!);
    const oldSun = solveInside({ ...SOLAR_SYSTEM_PRESETS.sun!, ageGyr: 9.0 });
    expect(youngSun.ok && nowSun.ok && oldSun.ok).toBe(true);
    if (youngSun.ok && nowSun.ok && oldSun.ok) {
      const cYoung = insideAtDepth(youngSun.value, SUN_M)!;
      const cNow = insideAtDepth(nowSun.value, SUN_M)!;
      const cOld = insideAtDepth(oldSun.value, SUN_M)!;
      if (cYoung.ok && cNow.ok && cOld.ok) {
        expect(cYoung.value.burning).toBe('pp-chain');
        expect(cNow.value.elements.H).toBeLessThan(cYoung.value.elements.H);
        expect(cOld.value.elements.H).toBeLessThan(cNow.value.elements.H);
        expect(cOld.value.elements.He).toBeGreaterThan(cNow.value.elements.He);
        expect(totalMass(cNow.value.elements)).toBeCloseTo(1, 12);
      }
    }

    const blueStar = solveInside(SOLAR_SYSTEM_PRESETS['blue-star']!);
    const redGiant = solveInside(SOLAR_SYSTEM_PRESETS['red-giant']!);
    const wd = solveInside(SOLAR_SYSTEM_PRESETS['white-dwarf']!);
    const ns = solveInside(SOLAR_SYSTEM_PRESETS['neutron-star']!);
    const bh = solveInside(SOLAR_SYSTEM_PRESETS['black-hole']!);
    expect(blueStar.ok && redGiant.ok && wd.ok && ns.ok && bh.ok).toBe(true);
    if (blueStar.ok && redGiant.ok && wd.ok && ns.ok && bh.ok) {
      expect(blueStar.value.zones[0]!.burning).toBe('cno-cycle');
      expect(blueStar.value.zones[0]!.convection).toBe('convective');
      expect(redGiant.value.zones.some(z => z.burning === 'triple-alpha')).toBe(true);
      expect(redGiant.value.zones.some(z => z.burning === 'cno-cycle')).toBe(true);
      expect(wd.value.zones[0]!.matter).toBe('carbon-oxygen-degenerate');
      expect(ns.value.zones.map(z => z.matter)).toEqual(['neutron-superfluid', 'nuclear-pasta', 'neutron-crust']);
      expect(bh.value.zones[0]!.matter).toBe('vacuum-horizon');
    }
  });
});

describe('Magnetic fields, winds, ovals, and stellar surfaces (src/makers/field)', () => {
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
    const probeDirections: readonly V3[] = [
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
        const pt: V3 = [dir[0] * model.radiusM * 1.35, dir[1] * model.radiusM * 1.35, dir[2] * model.radiusM * 1.35];
        const divRatio = normalizedDivergenceAt(model, pt, 'all-poles');
        expect(divRatio, `${key} div(B) at [${dir.join(',')}]`).toBeLessThan(1e-6);
      }

      if (key === 'earth' || key === 'jupiter') {
        const eqStart: V3 = [2.4 * model.radiusM, 0, 0];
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
        const abovePatch: V3 = [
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
    const nearPt: V3 = [25 * uranus.value.radiusM, 0, 0];
    const farPt: V3 = [60 * uranus.value.radiusM, 0, 0];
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

describe('Debug drawings, verb, world maps, search register, and failure paths', () => {
  it('draws flat-coloured core cuts, magnetic field lines, and auroral ovals into FlatScene', () => {
    const scene = new FlatScene();
    const earthInside = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(earthInside.ok).toBe(true);
    if (!earthInside.ok) return;
    const earthField = buildFieldModel(earthInside.value, 0n);
    const wind = stellarWindAt(
      { seed: 100, luminosityW: 3.828e26, ageGyr: 4.54, rotationPeriodS: 25.38 * 86400, radiusM: SUN_M },
      [AU, 0, 0],
      0n,
    );
    const bubble = worldBubbleOf(earthField, wind);
    const oval = auroralOvalOf(earthField, wind, bubble, 'air');

    const cutCounts = drawCoreCut(scene, 0, earthInside.value);
    expect(cutCounts.zonesDrawn).toBe(earthInside.value.zones.length);
    expect(cutCounts.triangles).toBeGreaterThan(50);

    const lineCounts = drawFieldLines(scene, 0, earthField);
    expect(lineCounts.lineCount).toBeGreaterThan(8);
    expect(lineCounts.closedCount).toBeGreaterThan(4);

    const ovalCounts = drawAuroralOval(scene, 0, oval, earthInside.value.shape.meanRadiusM);
    expect(ovalCounts.triangles).toBeGreaterThan(30);
    expect(ovalCounts.lines).toBeGreaterThan(30);
    expect(scene.patches.count).toBeGreaterThan(0);
    expect(scene.lines.count).toBeGreaterThan(0);
  });

  it('serves verb data and world maps and fills the star field register entries', () => {
    const sys = formSystem({ seed: 42, mass: 1, age: 4.5, metals: 0 });
    expect(askDeepField(['presets']).ok).toBe(true);
    expect(askDeepField(['inside', 'earth']).ok).toBe(true);
    expect(askDeepField(['depth', 'europa', '30']).ok).toBe(true);
    expect(askDeepField(['field', 'uranus', '1.4', '0.1', '0.3']).ok).toBe(true);
    expect(askDeepField(['line', 'jupiter', '2.0', '0', '0']).ok).toBe(true);
    expect(askDeepField(['wind', 'jupiter']).ok).toBe(true);
    expect(askDeepField(['star', 'sun', '18', '40']).ok).toBe(true);

    const sysBody = sys.bodies.find(b => b.kind === 'planet') ?? sys.bodies[0]!;
    const envRes = solveBodyEnvironment(sys, sysBody.id, 0n);
    expect(envRes.ok).toBe(true);
    const verbSys = askDeepField(['inside', sysBody.id], {}, { system: sys });
    expect(verbSys.ok).toBe(true);

    const starMaps = magneticWorldMaps({
      radiusM: SUN_M,
      star: {
        look: { seed: 7, gravity: 274, day: 25 * 86400, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        kelvin: 5772,
        time: 0n,
      },
    });
    expect(starMaps.some(m => m.id === 'star-magnetic')).toBe(true);

    for (const fieldId of ['star.burning', 'star.pressure', 'star.magnetic']) {
      const f = fieldOf(fieldId);
      expect(f.state, fieldId).toBe('used');
      expect(f.sample, fieldId).toBeDefined();
    }
    expect(fieldOf('star.burning').mix).toBeDefined();
    expect(fieldOf('star.magnetic').flow).toBeDefined();
  });

  it('returns explicit typed Result failures on every invalid input path', () => {
    const badMass = solveInside({ ...SOLAR_SYSTEM_PRESETS.earth!, massKg: -5 });
    expect(badMass).toEqual({ ok: false, error: { kind: 'non-positive-mass', massKg: -5 } });

    const badAge = solveInside({ ...SOLAR_SYSTEM_PRESETS.earth!, ageGyr: -0.1 });
    expect(badAge).toEqual({ ok: false, error: { kind: 'negative-age', ageGyr: -0.1 } });

    const badDepth = insideAt(SOLAR_SYSTEM_PRESETS.earth!, 9e8);
    expect(badDepth.ok).toBe(false);
    if (!badDepth.ok) expect(badDepth.error.kind).toBe('depth-outside-body');

    const earthField = solveField(SOLAR_SYSTEM_PRESETS.earth!, 0n);
    expect(earthField.ok).toBe(true);
    if (earthField.ok) {
      const deepPoint = fieldAtPoint(earthField.value, [0, 0, 10]);
      expect(deepPoint.ok).toBe(false);
      if (!deepPoint.ok) expect(deepPoint.error.kind).toBe('point-inside-core');

      const nanLine = traceFieldLine(earthField.value, [NaN, 0, 0]);
      expect(nanLine.ok).toBe(false);
      if (!nanLine.ok) expect(nanLine.error.kind).toBe('non-finite-point');

      const badSteps = traceFieldLine(earthField.value, [1e7, 0, 0], { maxSteps: 2 });
      expect(badSteps.ok).toBe(false);
      if (!badSteps.ok) expect(badSteps.error.kind).toBe('invalid-step-budget');
    }

    const badVerbAction = askDeepField(['not-a-subcommand']);
    expect(badVerbAction.ok).toBe(false);
    if (!badVerbAction.ok) expect(badVerbAction.error.kind).toBe('unknown-action');

    const badVerbTarget = askDeepField(['inside', 'no-such-planet']);
    expect(badVerbTarget.ok).toBe(false);
    if (!badVerbTarget.ok) expect(badVerbTarget.error.kind).toBe('unknown-target');
  });
});

const hashOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

describe('One law of a star\'s field, and the old scene unmoved', () => {
  it('reads on a star the very poles its picture is drawn from', () => {
    let compared = 0;
    for (let seed = 1; seed < 40 && compared < 3; seed++) {
      const system = formSystem({ seed, mass: 1, age: 0.6, metals: 0 });
      const body = stars(system)[0]!;
      const solved = solveInside(insideInputFromBody(system, body));
      if (!solved.ok) continue;
      const model = buildFieldModel(solved.value, steps(5e6));
      if (!model.star || model.star.poles.length === 0) continue;
      const drawn = sunNow({ id: body.id, position: [0, 0, 0], radiusM: body.radius, temperatureK: body.temperature,
        star: { seed: faceSeed(system, body), gravity: gravity(body), day: Math.abs(body.day), axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, steps(5e6));
      expect(model.star.poles).toEqual(drawn.poles);
      expect(model.star.m).toEqual(drawn.m);
      const read = surfaceFieldSampleAt(solved.value, steps(5e6), [0.6, 0.64, 0.48])!.vectorT;
      const law = starField(model.star, [0.6, 0.64, 0.48]);
      for (const axis of [0, 1, 2]) expect(read[axis]!).toBeCloseTo(law[axis]! * 1e-4, 9);
      compared++;
    }
    expect(compared).toBe(3);
  });

  it('draws the same groups of spots as before the laws moved', () => {
    const axes = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const slow = { id: 's', position: [0, 0, 0], radiusM: 6.957e8, temperatureK: 5772, star: { seed: 1234, gravity: 274, day: 25.4 * 86400, axes } } as never;
    const fast = { id: 's', position: [0, 0, 0], radiusM: 6.957e8, temperatureK: 5772, star: { seed: 77, gravity: 274, day: 6 * 86400, axes } } as never;
    // taken before sunNow asked starNow for its groups
    expect(hashOf([sunNow(slow, 10n ** 9n), sunNow(fast, 10n ** 9n), sunNow(fast, 10n ** 14n)])).toBe('ea6d7ffcd27df711');
  });

  it('keeps the star life\'s arc bit for bit', () => {
    const tracer = new Lines(KEPT_ARC_FIELD), lines: unknown[] = [], values: unknown[] = [];
    for (let i = 0; i < 12; i++) {
      const azimuth = i * 0.7, point: V3 = [0.6 * Math.cos(azimuth), 0.6 * Math.sin(azimuth), 0.8];
      lines.push(tracer.line(point, 174));
      values.push(tracer.at([point[0] * 1.3, point[1] * 1.3, point[2] * 1.3]), surfaceMagneticFieldAt(keptSurfaceField(), point));
    }
    // taken before the tracer was given the shared law
    expect([hashOf(lines), hashOf(values)]).toEqual(['1ec9488705f7e585', '73580d6b26a61e78']);
  });

  it('keeps the old scene\'s aurora numbers bit for bit', () => {
    const magnets: Magnet[] = [];
    for (let s = 1; s < 8; s++) for (const make of ['rock', 'gas', 'thin'] as const) magnets.push({ seed: s * 977, massKg: make === 'rock' ? 5.97e24 * s / 3 : 1e27 / (make === 'thin' ? 12 : 1), radiusM: make === 'rock' ? 6.4e6 : 6e7, daySeconds: 30000 * s, ageGyr: 0.7 * s, make, star: { watts: 3.8e26, au: make === 'rock' ? s / 3 : 5, ageGyr: 0.7 * s }, air: 'air' });
    // taken before the scaling laws moved into makers/field
    expect(hashOf(magnets.map(m => [auroraFieldOf(m), windAt(m), ovalOf(m, [1, 0, 0])]))).toBe('8dd1f01025bd6b81');
  });

  it('takes a place and a date for a depth, and says that the answer is the same all round', () => {
    const solved = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    const here = insideAtDepth(solved.value, 1.2e6, { direction: [1, 0, 0], moment: 0n });
    const there = insideAtDepth(solved.value, 1.2e6, { direction: [0, 0.6, 0.8], moment: steps(3e7) });
    expect(there).toEqual(here);
    expect(here.ok && here.value.sameAllRound).toBe(true);
  });

  it('turns the field on the ground with the ground', () => {
    const solved = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    const direction: V3 = [0.6, 0.64, 0.48];
    const early = surfaceFieldSampleAt(solved.value, 0n, direction)!;
    const later = surfaceFieldSampleAt(solved.value, steps(solved.value.spinPeriodS * 1000.37), direction)!;
    for (const axis of [0, 1, 2]) expect(later.vectorT[axis]!).toBeCloseTo(early.vectorT[axis]!, 12);
  });
});

describe('Joined by the plug', () => {
  it('is found on the page and answers deep with data or a usage line', async () => {
    expect(plugs.map(plug => plug.id)).toContain('deep-field');
    const ask = { flags: {}, seed: 1, how: NONE, moment: 0n, address: null, take: () => ({ ok: false, error: { kind: 'off' } }) } as never;
    const card = deepFieldPlug.verbs[0]!;
    const inside = await card.answer({ ...(ask as object), args: ['inside', 'earth'] } as never);
    expect(inside.ok && (inside.value as { bodyClass: string }).bodyClass).toBeTruthy();
    const none = await card.answer({ ...(ask as object), args: ['inside', 'nowhere'] } as never);
    expect(!none.ok && none.error.kind).toBe('usage');
    const fields = await deepFieldPlug.fields.open();
    expect(fields.map(field => field.id)).toContain('planet.depthPressure');
  });
});
