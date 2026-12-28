import type { SubsurfaceDipole } from '../../../core/physics/dynamics/harmonics';
import { bellDraw, childOf, draw } from '../../../core/random/chain';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { DAY } from '../../../universe/systems/record';
import type { InsideProfile } from '../interiors/records';
import { crustalFieldModel, planetaryReversalAt, unmagnetizedFieldModel } from './crust';
import { evaluateGaussHarmonicsT, rotateZ } from '../../../core/physics/dynamics/harmonics';
import type { FieldContext, FieldModel } from './records';
import { coreFieldT, giantFieldT, poleCoefficients } from './scaling';
import { compactStarFieldModel, magneticStarModel, radiativeStarFieldModel } from './star/model';

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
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
    return compactStarFieldModel(profile, moment, rotationAngleRad, absSpinS);
  }
  if (profile.bodyClass === 'main-sequence' || profile.bodyClass === 'giant-star') {
    if (profile.dynamo.shellKind === 'stellar-convection') {
      return magneticStarModel(profile, moment, rotationAngleRad, context);
    }
    return radiativeStarFieldModel(profile, moment, rotationAngleRad, context);
  }

  if (!profile.dynamo.active) {
    // source: Dunlop & Ozdemir 1997 Rock Magnetism magnetite Curie point 853 K / pyrrhotite 593 K; resurfacing erases remanence
    const preservesRemanence =
      profile.dynamo.ancientActive
      && profile.surfaceWarmthK < 610
      && profile.heat.tectonicRegime !== 'episodic'
      && profile.heat.tectonicRegime !== 'pipe-heat';

    if (preservesRemanence) return crustalFieldModel(profile, moment, rotationAngleRad);
    return unmagnetizedFieldModel(profile, moment, rotationAngleRad);
  }

  const s = childOf(profile.seed, 'land', 2);
  const coreShare = Math.min(0.92, Math.max(0.15, profile.dynamo.outerRadiusM / rM));
  let dynamoCoreT = 0;
  let dipolar = profile.dynamo.shellKind !== 'ionic-water';

  if (profile.dynamo.shellKind === 'iron-core') {
    // source: Christensen, Holzwarth & Reiners 2009 Nature 457, 167 (src/kinds/cosmos/aurora/magnetism.ts); Christensen 2006 slow-rotator skin attenuation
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

  const { g: gaussG, h: gaussH, dipoleT: eqDipoleT } = poleCoefficients({
    seed: s, coreT: dynamoCoreT, coreShare, dipoleShare, tilt, lon, sign,
  });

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
