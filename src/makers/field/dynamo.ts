import { bellDraw, childOf, draw } from '../../core/chain';
import type { Vector3 } from '../../core/light/sunlight';
import { phase, rate, seconds, steps, window, words, YEAR_S, type Moment } from '../../universe/time/clock';
import { spinOf } from '../../universe/systems/stars/compact';
import { DAY, gravity, SUN_K, SUN_KG, SUN_M } from '../../universe/systems/record';
import type { InsideProfile } from '../inside/records';
import { evaluateGaussHarmonicsT, evaluatePointDipoleT, rotateZ } from './harmonics';
import { coreFieldT, giantFieldT, poleCoefficients } from './scaling';
import { groupsClock, starNow } from './star/poles';
import { SOURCE, sunLaws, type SunNow, type SunStar } from './star/sun-rows';
import type {
  FieldContext,
  FieldModel,
  MagneticRegime,
  ReversalState,
  SubsurfaceDipole,
} from './records';

const LIGHT_C = 299792458;

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

function cross3(a: Vector3, b: Vector3): Vector3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// source: Cande & Kent 1995 JGR 100, 6093 geomagnetic polarity chrons (~300-600 kyr, transition ~6 kyr)
function planetaryReversalAt(seed: number, moment: Moment): ReversalState {
  const chronYears = 3.2e5 + 3.6e5 * draw(seed, 'field.chron-years');
  const chronSteps = steps(chronYears * YEAR_S);
  // source: offset by 0.35 chron so moment=0n sits safely inside a stable chron rather than on a boundary
  const w = window(moment, chronSteps, -(chronSteps / 3n));
  const [lo] = words(w.number);
  const chronIndex = lo | 0;
  const polaritySign: -1 | 1 = w.number === 0n
    ? (draw(seed, 'field.sign') < 0.5 ? -1 : 1)
    : (draw(seed, 'field.chron-sign', chronIndex) < 0.5 ? -1 : 1);
  const nextSign: -1 | 1 = (w.number + 1n) === 0n
    ? (draw(seed, 'field.sign') < 0.5 ? -1 : 1)
    : (draw(seed, 'field.chron-sign', (chronIndex + 1) | 0) < 0.5 ? -1 : 1);

  const halfTransitionShare = Math.min(0.04, 3000 / chronYears);
  if (polaritySign !== nextSign && w.share > 1 - halfTransitionShare) {
    const u = (1 - w.share) / halfTransitionShare;
    return {
      polaritySign,
      dipoleScale01: Math.max(0.08, u),
      inTransition: true,
      chronIndex,
      cyclePhase01: w.share,
    };
  }
  const prevSign: -1 | 1 = (w.number - 1n) === 0n
    ? (draw(seed, 'field.sign') < 0.5 ? -1 : 1)
    : (draw(seed, 'field.chron-sign', (chronIndex - 1) | 0) < 0.5 ? -1 : 1);
  if (polaritySign !== prevSign && w.share < halfTransitionShare) {
    const u = w.share / halfTransitionShare;
    return {
      polaritySign,
      dipoleScale01: Math.max(0.08, u),
      inTransition: true,
      chronIndex,
      cyclePhase01: w.share,
    };
  }
  return {
    polaritySign,
    dipoleScale01: 1,
    inTransition: false,
    chronIndex,
    cyclePhase01: w.share,
  };
}

// source: Purucker et al. 2000 GRL 27, 2449 & Acuna et al. 1999 Science 284, 790 equivalent-source crustal dipoles
function buildCrustalPatches(profile: InsideProfile): readonly SubsurfaceDipole[] {
  const s = childOf(profile.seed, 'land', 7);
  const count = 22;
  const rM = profile.shape.meanRadiusM;
  const burialDepthM = Math.max(15000, Math.min(75000, 0.014 * rM));
  const sourceRadiusM = rM - burialDepthM;
  // source: Mars crustal anomalies reach ~1500 nT at surface over ~150 km scale; lunar anomalies ~20-150 nT
  const massScale = Math.min(2.2, Math.max(0.08, (profile.massKg / 6.417e23) ** 0.65));
  const peakSurfaceT = 1.2e-6 * massScale;
  const patches: SubsurfaceDipole[] = [];
  const highlandsNorth = draw(s, 'field.dichotomy') < 0.5 ? 1 : -1;

  for (let i = 0; i < count; i++) {
    const uLat = draw(s, 'field.patch-lat', i);
    const biasedZ = highlandsNorth * (1 - 1.55 * (uLat ** 1.35));
    const z = Math.max(-0.98, Math.min(0.98, biasedZ));
    const lon = 2 * Math.PI * draw(s, 'field.patch-lon', i);
    const xy = Math.sqrt(Math.max(0, 1 - z * z));
    const dir: Vector3 = [xy * Math.cos(lon), xy * Math.sin(lon), z];
    const east: Vector3 = [-Math.sin(lon), Math.cos(lon), 0];
    const north = cross3(dir, east);

    const orientAngle = 2 * Math.PI * draw(s, 'field.patch-orient', i);
    const radialTilt = 0.5 * (2 * draw(s, 'field.patch-radial', i) - 1);
    const strengthShare = 0.3 + 1.2 * (draw(s, 'field.patch-amp', i) ** 1.4);
    const momentMag = peakSurfaceT * strengthShare * (burialDepthM ** 3);
    const horizMag = Math.sqrt(Math.max(0, 1 - radialTilt * radialTilt));
    const mDir = unit3([
      radialTilt * dir[0] + horizMag * (Math.cos(orientAngle) * east[0] + Math.sin(orientAngle) * north[0]),
      radialTilt * dir[1] + horizMag * (Math.cos(orientAngle) * east[1] + Math.sin(orientAngle) * north[1]),
      radialTilt * dir[2] + horizMag * (Math.cos(orientAngle) * east[2] + Math.sin(orientAngle) * north[2]),
    ]);

    patches.push({
      positionM: [dir[0] * sourceRadiusM, dir[1] * sourceRadiusM, dir[2] * sourceRadiusM],
      momentTm3: [mDir[0] * momentMag, mDir[1] * momentMag, mDir[2] * momentMag],
      label: `crustal-patch-${i}`,
    });
  }
  return patches;
}

function unmagnetizedFieldModel(profile: InsideProfile, moment: Moment, rotationAngleRad: number): FieldModel {
  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: profile.shape.meanRadiusM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: 'none',
    scalarStrengthT: 0,
    surfaceEquatorialDipoleT: 0,
    surfaceMaxT: 0,
    dipoleAxis: [0, 0, 1],
    dipoleTiltRad: 0,
    dipoleMomentTm3: [0, 0, 0],
    gaussG: [],
    gaussH: [],
    subsurfaceDipoles: [],
    reversal: { polaritySign: 1, dipoleScale01: 0, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
    outerBoundaryRadiusM: Infinity,
    outerBoundaryKind: 'infinity',
    profile,
  };
}

export function studyStarOf(profile: InsideProfile): SunStar {
  const radius = profile.shape.meanRadiusM / SUN_M, teff = profile.surfaceWarmthK;
  return {
    seed: profile.faceSeed, teff, logg: Math.log10(100 * gravity({ mass: profile.massKg, radius: profile.shape.meanRadiusM })), radius,
    lum: radius ** 2 * (teff / SUN_K) ** 4, period: Math.abs(profile.spinPeriodS) / DAY,
  };
}

export function studyStarAt(profile: InsideProfile, moment: Moment): { readonly now: SunNow; readonly days: number } {
  const star = studyStarOf(profile), groups = groupsClock(moment, sunLaws(star), profile.kept);
  return { now: starNow(star, groups), days: seconds(groups) / DAY };
}

function magneticStarModel(profile: InsideProfile, moment: Moment, rotationAngleRad: number, context: FieldContext): FieldModel {
  const rM = profile.shape.meanRadiusM;
  const { now, days } = studyStarAt(profile, moment);
  // source: 1 G = 1e-4 T; the dipole m is the field at the equator
  const eqT = Math.hypot(now.m[0], now.m[1], now.m[2]) * 1e-4;
  const axisBody = unit3(now.m);
  const axisRot = rotateZ(axisBody, rotationAngleRad);
  const cycles = days / now.laws.cycle;
  const windKmS = context.windSpeedKmS ?? Math.max(250, 430 * Math.sqrt((profile.massKg / SUN_KG) / (rM / SUN_M)));
  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: rM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: 'stellar-cycle',
    scalarStrengthT: eqT,
    surfaceEquatorialDipoleT: eqT,
    // source: sun-rows.ts bpeak, the peak field of a spot
    surfaceMaxT: Math.max(2 * eqT, now.poles.length > 0 ? now.laws.bpeak * 1e-4 : 0),
    dipoleAxis: axisRot,
    dipoleTiltRad: Math.acos(Math.min(1, Math.abs(axisRot[2]))),
    dipoleMomentTm3: [axisRot[0] * eqT * rM ** 3, axisRot[1] * eqT * rM ** 3, axisRot[2] * eqT * rM ** 3],
    gaussG: [axisBody[2] * eqT * 1e9, axisBody[0] * eqT * 1e9],
    gaussH: [0, axisBody[1] * eqT * 1e9],
    subsurfaceDipoles: [],
    star: { m: now.m, rss: SOURCE, poles: now.poles },
    reversal: {
      polaritySign: now.m[2] >= 0 ? 1 : -1,
      dipoleScale01: Math.abs(Math.cos(Math.PI * (cycles - 0.4))),
      inTransition: Math.abs(Math.cos(Math.PI * (cycles - 0.4))) < 0.2,
      chronIndex: Math.floor(cycles),
      cyclePhase01: cycles - Math.floor(cycles),
    },
    outerBoundaryRadiusM: SOURCE * rM,
    outerBoundaryKind: 'source-surface',
    windSpeedKmS: windKmS,
    profile,
  };
}

export function buildFieldModel(
  profile: InsideProfile,
  moment: Moment = 0n,
  context: FieldContext = {},
): FieldModel {
  const rM = profile.shape.meanRadiusM;
  const absSpinS = Math.abs(profile.spinPeriodS);
  const spinDir = profile.spinPeriodS < 0 ? -1 : 1;
  const turnShare = absSpinS > 0 && Number.isFinite(absSpinS)
    ? phase(moment, rate(absSpinS))
    : 0;
  const rotationAngleRad = spinDir * 2 * Math.PI * turnShare;

  if (profile.bodyClass === 'black-hole') {
    return unmagnetizedFieldModel(profile, moment, rotationAngleRad);
  }

  if (profile.bodyClass === 'neutron-star' || profile.bodyClass === 'white-dwarf') {
    const s = childOf(profile.seed, 'body', 5);
    const tilt = Math.acos(1 - 2 * draw(s, 'field.compact-lean'));
    const lon = 2 * Math.PI * draw(s, 'field.compact-lon');
    let polarFieldT: number;
    let regime: MagneticRegime;
    let outerBoundaryRadiusM = Infinity;
    let outerBoundaryKind: FieldModel['outerBoundaryKind'] = 'infinity';
    const buriedDipoles: SubsurfaceDipole[] = [];

    if (profile.bodyClass === 'neutron-star') {
      // source: compact.ts pulsar spin-down & polar field in Gauss -> Tesla (1 G = 1e-4 T)
      const coolingGyr = Math.max(1e-6, profile.ageGyr);
      const nsSpin = spinOf(profile.seed, coolingGyr);
      polarFieldT = nsSpin.field * 1e-4;
      regime = 'pulsar-magnetar';
      const spinS = absSpinS > 0 ? absSpinS : nsSpin.day;
      outerBoundaryRadiusM = Math.max(2 * rM, (LIGHT_C * spinS) / (2 * Math.PI));
      outerBoundaryKind = 'light-cylinder';
      if (polarFieldT > 1e8) {
        for (let i = 0; i < 6; i++) {
          const z = 2 * draw(s, 'field.crust-z', i) - 1;
          const az = 2 * Math.PI * draw(s, 'field.crust-az', i);
          const xy = Math.sqrt(Math.max(0, 1 - z * z));
          const dir: Vector3 = [xy * Math.cos(az), xy * Math.sin(az), z];
          const depth = 0.08 * rM;
          const mMag = 0.25 * polarFieldT * (depth ** 3);
          buriedDipoles.push({
            positionM: [dir[0] * (rM - depth), dir[1] * (rM - depth), dir[2] * (rM - depth)],
            momentTm3: [dir[0] * mMag, dir[1] * mMag, dir[2] * mMag],
            label: `neutron-crust-${i}`,
          });
        }
      }
    } else {
      // source: compact.ts 20% magnetic white dwarfs (1e6..1e9 G = 100..1e5 T), 80% <= 0.1 T
      const isMagneticWd = draw(s, 'field.wd-magnet') < 0.2;
      polarFieldT = isMagneticWd
        ? 10 ** (2 + 3 * draw(s, 'field.wd-strength'))
        : 10 ** (-3 + 2 * draw(s, 'field.wd-strength'));
      regime = 'fossil-compact';
    }

    const eqDipoleT = 0.5 * polarFieldT;
    const axisBody: Vector3 = [Math.sin(tilt) * Math.cos(lon), Math.sin(tilt) * Math.sin(lon), Math.cos(tilt)];
    const axisRot = rotateZ(axisBody, rotationAngleRad);
    const mScale = eqDipoleT * (rM ** 3);
    const gNt = [axisBody[2] * eqDipoleT * 1e9, axisBody[0] * eqDipoleT * 1e9];
    const hNt = [0, axisBody[1] * eqDipoleT * 1e9];

    return {
      bodyId: profile.id,
      seed: profile.seed,
      moment,
      radiusM: rM,
      spinPeriodS: profile.spinPeriodS,
      rotationAngleRad,
      regime,
      scalarStrengthT: eqDipoleT,
      surfaceEquatorialDipoleT: eqDipoleT,
      surfaceMaxT: polarFieldT * (buriedDipoles.length ? 1.25 : 1),
      dipoleAxis: axisRot,
      dipoleTiltRad: Math.min(tilt, Math.PI - tilt),
      dipoleMomentTm3: [axisRot[0] * mScale, axisRot[1] * mScale, axisRot[2] * mScale],
      gaussG: gNt,
      gaussH: hNt,
      subsurfaceDipoles: buriedDipoles,
      reversal: { polaritySign: 1, dipoleScale01: 1, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
      outerBoundaryRadiusM,
      outerBoundaryKind,
      profile,
    };
  }

  if (profile.bodyClass === 'main-sequence' || profile.bodyClass === 'giant-star') {
    if (profile.dynamo.shellKind === 'stellar-convection') return magneticStarModel(profile, moment, rotationAngleRad, context);

    // source: Wade et al. 2016 MNRAS 456, 2 MiMeS ~10% of radiative OB/A stars host strong fossil dipoles (0.03-0.3 T)
    const s = childOf(profile.seed, 'body', 6);
    const apStar = draw(s, 'field.ap-star') < 0.1;
    const eqT = apStar ? 0.04 + 0.25 * draw(s, 'field.ap-strength') : 1.5e-4;
    const tilt = Math.acos(1 - 2 * draw(s, 'field.ap-tilt'));
    const lon = 2 * Math.PI * draw(s, 'field.ap-lon');
    const axisBody: Vector3 = [Math.sin(tilt) * Math.cos(lon), Math.sin(tilt) * Math.sin(lon), Math.cos(tilt)];
    const axisRot = rotateZ(axisBody, rotationAngleRad);
    const mScale = eqT * (rM ** 3);
    return {
      bodyId: profile.id,
      seed: profile.seed,
      moment,
      radiusM: rM,
      spinPeriodS: profile.spinPeriodS,
      rotationAngleRad,
      regime: 'fossil-compact',
      scalarStrengthT: eqT,
      surfaceEquatorialDipoleT: eqT,
      surfaceMaxT: 2 * eqT,
      dipoleAxis: axisRot,
      dipoleTiltRad: Math.min(tilt, Math.PI - tilt),
      dipoleMomentTm3: [axisRot[0] * mScale, axisRot[1] * mScale, axisRot[2] * mScale],
      gaussG: [axisBody[2] * eqT * 1e9, axisBody[0] * eqT * 1e9],
      gaussH: [0, axisBody[1] * eqT * 1e9],
      subsurfaceDipoles: [],
      reversal: { polaritySign: 1, dipoleScale01: 1, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
      outerBoundaryRadiusM: (context.sourceSurfaceRadii ?? 2.5) * rM,
      outerBoundaryKind: 'source-surface',
      windSpeedKmS: context.windSpeedKmS ?? 950,
      profile,
    };
  }

  if (!profile.dynamo.active) {
    // source: Dunlop & Ozdemir 1997 Rock Magnetism magnetite Curie point 853 K / pyrrhotite 593 K; resurfacing erases remanence
    const preservesRemanence =
      profile.dynamo.ancientActive
      && profile.surfaceWarmthK < 610
      && profile.heat.tectonicRegime !== 'episodic'
      && profile.heat.tectonicRegime !== 'pipe-heat';

    if (preservesRemanence) {
      const patches = buildCrustalPatches(profile);
      let maxSurfaceT = 0;
      for (const patch of patches) {
        const len = Math.hypot(patch.positionM[0], patch.positionM[1], patch.positionM[2]);
        const surfacePoint: Vector3 = len > 0
          ? [(patch.positionM[0] / len) * rM, (patch.positionM[1] / len) * rM, (patch.positionM[2] / len) * rM]
          : [0, 0, rM];
        let bx = 0;
        let by = 0;
        let bz = 0;
        for (const p of patches) {
          const b = evaluatePointDipoleT(surfacePoint, p);
          bx += b[0];
          by += b[1];
          bz += b[2];
        }
        maxSurfaceT = Math.max(maxSurfaceT, Math.hypot(bx, by, bz));
      }

      return {
        bodyId: profile.id,
        seed: profile.seed,
        moment,
        radiusM: rM,
        spinPeriodS: profile.spinPeriodS,
        rotationAngleRad,
        regime: 'crustal-patches',
        scalarStrengthT: 0.25 * maxSurfaceT,
        surfaceEquatorialDipoleT: 0,
        surfaceMaxT: maxSurfaceT,
        dipoleAxis: [0, 0, 1],
        dipoleTiltRad: 0,
        dipoleMomentTm3: [0, 0, 0],
        gaussG: [],
        gaussH: [],
        subsurfaceDipoles: patches,
        reversal: { polaritySign: 1, dipoleScale01: 0, inTransition: false, chronIndex: 0, cyclePhase01: 0 },
        outerBoundaryRadiusM: Infinity,
        outerBoundaryKind: 'infinity',
        profile,
      };
    }

    return unmagnetizedFieldModel(profile, moment, rotationAngleRad);
  }

  const s = childOf(profile.seed, 'land', 2);
  const coreShare = Math.min(0.92, Math.max(0.15, profile.dynamo.outerRadiusM / rM));
  let dynamoCoreT = 0;
  let dipolar = profile.dynamo.shellKind !== 'ionic-water';

  if (profile.dynamo.shellKind === 'iron-core') {
    // source: Christensen, Holzwarth & Reiners 2009 Nature 457, 167 (src/kinds/aurora/field.ts); Christensen 2006 slow-rotator skin attenuation
    const flux = Math.max(1e-6, profile.heat.coreBuoyancyFluxWm2);
    const rho = Math.max(3000, profile.dynamo.meanDensityKgM3);
    const slowRotatorAttenuation = 1 / (1 + ((absSpinS / (7 * DAY)) ** 1.25));
    dynamoCoreT = coreFieldT(rho, flux) * slowRotatorAttenuation;
    // source: Christensen & Aubert 2006 local Rossby transition at Ro_l ~ 0.12
    dipolar = profile.dynamo.rossbyNumber < 0.12;
  } else {
    const lumW = Math.max(1e10, profile.heat.surfaceOutflowW);
    const isThinShell = profile.dynamo.shellKind === 'ionic-water';
    dynamoCoreT = giantFieldT(profile.massKg, lumW, rM, isThinShell);
    dipolar = !isThinShell;
  }

  const reversal = planetaryReversalAt(s, moment);
  const dipoleShare = (dipolar ? 0.55 : 0.25) * reversal.dipoleScale01;
  // source: Stanley & Bloxham 2004 Nature 428, 151 Uranus & Neptune high-tilt (35-65 deg) thin-shell non-dipolar dynamos
  const baseTilt = dipolar
    ? Math.min(0.45, (Math.abs(bellDraw(s, 'field.tilt')) * 9 * Math.PI) / 180)
    : (38 + 26 * draw(s, 'field.tilt')) * (Math.PI / 180);
  const tilt = reversal.inTransition
    ? 0.5 * Math.PI * (1 - reversal.dipoleScale01) + baseTilt * reversal.dipoleScale01
    : baseTilt;
  const lon = 2 * Math.PI * draw(s, 'field.lon');
  const sign = reversal.polaritySign;

  const { g: gaussG, h: gaussH, dipoleT: eqDipoleT } = poleCoefficients({ seed: s, coreT: dynamoCoreT, coreShare, dipoleShare, tilt, lon, sign });

  const axisBody: Vector3 = unit3([
    Math.sin(tilt) * Math.cos(lon) * sign,
    Math.sin(tilt) * Math.sin(lon) * sign,
    Math.cos(tilt) * sign,
  ]);
  const axisRot = rotateZ(axisBody, rotationAngleRad);
  const mScale = eqDipoleT * (rM ** 3);
  const dipoleMomentTm3: Vector3 = [axisRot[0] * mScale, axisRot[1] * mScale, axisRot[2] * mScale];

  let surfaceMaxT = 2 * eqDipoleT;
  for (let i = 0; i < 24; i++) {
    const z = 1 - (2 * i + 1) / 24;
    const az = i * 2.39996323;
    const xy = Math.sqrt(Math.max(0, 1 - z * z));
    const b = evaluateGaussHarmonicsT([xy * Math.cos(az) * rM, xy * Math.sin(az) * rM, z * rM], rM, gaussG, gaussH, 3);
    surfaceMaxT = Math.max(surfaceMaxT, Math.hypot(b[0], b[1], b[2]));
  }

  const mpRadiusM = context.magnetopauseRadiusM && context.magnetopauseRadiusM > 1.05 * rM
    ? context.magnetopauseRadiusM
    : Infinity;
  let imageDipole: SubsurfaceDipole | undefined;
  if (Number.isFinite(mpRadiusM)) {
    // source: Chapman & Ferraro 1931 image dipole at 2*R_mp sunward compresses dayside & stretches nightside with exact div(B) = 0 inside R_mp
    const sunDir = unit3(context.starDirection ?? [1, 0, 0]);
    imageDipole = {
      positionM: [sunDir[0] * 2 * mpRadiusM, sunDir[1] * 2 * mpRadiusM, sunDir[2] * 2 * mpRadiusM],
      momentTm3: dipoleMomentTm3,
      label: 'chapman-ferraro-image',
    };
  }

  return {
    bodyId: profile.id,
    seed: profile.seed,
    moment,
    radiusM: rM,
    spinPeriodS: profile.spinPeriodS,
    rotationAngleRad,
    regime: dipolar && !reversal.inTransition ? 'dipolar-dynamo' : 'multipolar-dynamo',
    scalarStrengthT: dipolar ? eqDipoleT : Math.max(eqDipoleT, 0.45 * surfaceMaxT),
    surfaceEquatorialDipoleT: eqDipoleT,
    surfaceMaxT,
    dipoleAxis: axisRot,
    dipoleTiltRad: Math.acos(Math.max(-1, Math.min(1, Math.abs(axisRot[2])))),
    dipoleMomentTm3,
    gaussG,
    gaussH,
    subsurfaceDipoles: [],
    reversal,
    outerBoundaryRadiusM: mpRadiusM,
    outerBoundaryKind: Number.isFinite(mpRadiusM) ? 'magnetopause' : 'infinity',
    ...(imageDipole ? { imageDipole } : {}),
    profile,
  };
}
