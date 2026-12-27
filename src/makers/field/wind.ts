import { childOf, draw } from '../../core/chain';
import type { Vector3 } from '../../core/light/sunlight';
import { phase, rate, steps, window, words, YEAR_S, type Moment } from '../../universe/time/clock';
import { escapedShare } from '../../universe/systems/air/escape';
import { AU, EARTH_KG, EARTH_M, G } from '../../universe/systems/record';
import type { InsideBodyInput } from '../inside/records';
import type {
  AtmosphericWindLoss,
  AuroralOval,
  CrustalAuroraPatch,
  FieldModel,
  MoonCouplingInput,
  MoonFootprint,
  RadiationBeltModel,
  RadiationBeltZone,
  StellarWindSample,
  WorldBubble,
  WorldMineralsDoseHandoff,
} from './records';
import { ovalBand, ovalPowerW, reachRadii, stormDrive, windDensityCm3, windRadialNt, windSpeedKmS, windYouth } from './scaling';
import { rotateZ } from './harmonics';
import { fieldAtPoint, fieldOnGround, traceFieldLine } from './trace';

const MU0 = 4e-7 * Math.PI;
const PROTON_KG = 1.67262192e-27;

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [1, 0, 0];
}

function dot3(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export interface WindStarInput {
  readonly seed: number;
  readonly luminosityW: number;
  readonly ageGyr: number;
  readonly rotationPeriodS: number;
  readonly radiusM: number;
  readonly flareActivity?: number;
}

// source: Parker 1958 ApJ 128, 664 & Wood et al. 2005 ApJL 628, L143 young-star wind scaling + src/kinds/aurora/field.ts windAt
export function stellarWindAt(
  star: WindStarInput,
  positionFromStarM: Vector3,
  moment: Moment = 0n,
): StellarWindSample {
  const distanceM = Math.max(star.radiusM * 1.05, Math.hypot(positionFromStarM[0], positionFromStarM[1], positionFromStarM[2]));
  const dAu = distanceM / AU;
  const rHat = unit3(positionFromStarM);
  const seed = childOf(star.seed, 'body', 11);

  const youthFactor = windYouth(star.ageGyr);
  const baseSpeedKmS = windSpeedKmS(dAu, draw(seed, 'field.wind-base'));

  // source: corotating high-speed stream gusts from coronal holes + transient CME gusts delayed by d / v_wind
  const travelS = distanceM / (baseSpeedKmS * 1e3);
  const launchMoment = moment - steps(Math.min(1e11, travelS));
  const rotS = Math.max(3600, Math.abs(star.rotationPeriodS));
  const streamLon = Math.atan2(positionFromStarM[1], positionFromStarM[0]) - 2 * Math.PI * phase(launchMoment, rate(rotS));
  const cirStream = 0.5 + 0.5 * Math.cos(2 * streamLon + 2 * Math.PI * draw(seed, 'field.wind-stream'));

  const cmeWindow = window(launchMoment, steps(16 * 3600));
  const [cmeSlot] = words(cmeWindow.number);
  const activity = Math.max(0.05, star.flareActivity ?? Math.min(25, youthFactor ** 0.7));
  const cmeChance = Math.min(0.65, 0.045 * activity);
  const cmeHit = draw(seed, 'field.cme-hit', cmeSlot) < cmeChance
    && cmeWindow.share > 0.15
    && cmeWindow.share < 0.65;
  const cmeBoost = cmeHit ? 1.8 + 1.4 * draw(seed, 'field.cme-strength', cmeSlot) : 1;

  const gustFactor = (0.85 + 0.45 * cirStream) * (cmeHit ? 1.65 : 1);
  const speedKmS = baseSpeedKmS * gustFactor;
  const protonDensityCm3 = windDensityCm3(youthFactor, star.luminosityW, dAu, speedKmS) * cmeBoost;

  const radialNt = windRadialNt(youthFactor, dAu) * (cmeHit ? 2.4 : 1);
  const omega = (2 * Math.PI) / rotS;
  const xy = Math.hypot(positionFromStarM[0], positionFromStarM[1]);
  const sinTheta = xy / distanceM;
  const spiralRatio = (omega * distanceM * sinTheta) / (speedKmS * 1e3);
  const azimuthalNt = -radialNt * spiralRatio;
  const phiHat: Vector3 = xy > 1e-6 ? [-positionFromStarM[1] / xy, positionFromStarM[0] / xy, 0] : [0, 1, 0];

  const signSector = Math.cos(streamLon) >= 0 ? 1 : -1;
  const fieldVectorNt: Vector3 = [
    signSector * (radialNt * rHat[0] + azimuthalNt * phiHat[0]),
    signSector * (radialNt * rHat[1] + azimuthalNt * phiHat[1]),
    signSector * (radialNt * rHat[2] + azimuthalNt * phiHat[2]),
  ];
  const fieldMagnitudeNt = Math.hypot(fieldVectorNt[0], fieldVectorNt[1], fieldVectorNt[2]);
  const dynamicPressurePa = PROTON_KG * protonDensityCm3 * 1e6 * ((speedKmS * 1e3) ** 2);
  // source: Marsch et al. 1982 JGR 87, 52 radial solar wind proton cooling T(r) ~ 1.2e5 K * r_AU^-0.7
  const temperatureK = 1.2e5 * (dAu ** -0.7) * (cmeHit ? 2.5 : 1);
  const drive = stormDrive(speedKmS, fieldMagnitudeNt);

  return {
    distanceM,
    distanceAu: dAu,
    speedKmS,
    radialVelocityMs: [rHat[0] * speedKmS * 1e3, rHat[1] * speedKmS * 1e3, rHat[2] * speedKmS * 1e3],
    protonDensityCm3,
    fieldVectorNt,
    fieldMagnitudeNt,
    dynamicPressurePa,
    temperatureK,
    gustFactor,
    cmeActive: cmeHit,
    stormDrive: drive,
  };
}

// source: Chapman & Ferraro 1931; Shue et al. 1997 JGR 102, 9497 magnetopause shape r(theta) = r0 * (2 / (1 + cos theta))^alpha; Farris & Russell 1994 bow shock
export function worldBubbleOf(
  worldField: FieldModel,
  wind: StellarWindSample,
  surfacePressurePa = worldField.profile.surfacePressurePa,
): WorldBubble {
  const rP = worldField.radiusM;
  const totalWindPa = Math.max(1e-16, wind.dynamicPressurePa + ((wind.fieldMagnitudeNt * 1e-9) ** 2) / (2 * MU0));
  const dipoleReachRadii = worldField.surfaceEquatorialDipoleT > 0
    ? reachRadii(worldField.surfaceEquatorialDipoleT, totalWindPa)
    : 0;

  let shieldKind: WorldBubble['shieldKind'];
  let standoffRadii: number;
  if (dipoleReachRadii > 1.08) {
    shieldKind = 'magnetosphere';
    standoffRadii = dipoleReachRadii;
  } else if (worldField.regime === 'crustal-patches' && worldField.surfaceMaxT > 0) {
    const patchReach = ((1.44 * worldField.surfaceMaxT) ** (1 / 3)) / ((2 * MU0 * totalWindPa) ** (1 / 6));
    shieldKind = patchReach > 1.01 ? 'crustal-umbrellas' : surfacePressurePa > 50 ? 'ionosphere-induced' : 'bare';
    standoffRadii = Math.max(1.03, Math.min(1.35, patchReach));
  } else if (surfacePressurePa > 100) {
    // source: Luhmann 1986 Space Sci. Rev. 44, 241 Venus/Mars induced ionospheric magnetopause ~1.05-1.12 R_p
    shieldKind = 'ionosphere-induced';
    standoffRadii = 1.08;
  } else {
    shieldKind = 'bare';
    standoffRadii = 1.0;
  }

  const magnetopauseRadiusM = standoffRadii * rP;
  const bowShockRadiusM = shieldKind === 'bare' ? rP : 1.28 * magnetopauseRadiusM;
  // source: Shue et al. 1997 flaring exponent alpha ~ 0.58 + 0.01 * stormDrive
  const flaringAlpha = Math.min(0.82, 0.58 + 0.012 * Math.min(15, wind.stormDrive));
  const polarCapColatitudeRad = shieldKind === 'magnetosphere'
    ? Math.asin(Math.min(1, Math.sqrt(1.02 / standoffRadii)))
    : 0.5 * Math.PI;
  const openSkyShare = shieldKind === 'magnetosphere'
    ? 1 - Math.cos(polarCapColatitudeRad)
    : shieldKind === 'crustal-umbrellas'
      ? 0.82
      : 1;

  return {
    shieldKind,
    magnetopauseRadiusM,
    magnetopauseRadii: standoffRadii,
    bowShockRadiusM,
    flaringAlpha,
    polarCapColatitudeRad,
    openSkyShare,
    magnetopauseDistanceAtAngleM(angleFromStarRad: number) {
      if (shieldKind === 'bare') return rP;
      const denom = Math.max(0.06, 1 + Math.cos(angleFromStarRad));
      return magnetopauseRadiusM * ((2 / denom) ** flaringAlpha);
    },
  };
}

// source: Goldreich & Lynden-Bell 1969 ApJ 156, 59; Saur et al. 2004; Clarke et al. 2002 Io-Jupiter electrodynamic footprint & plasma torus
export function computeMoonFootprints(
  giantField: FieldModel,
  bubble: WorldBubble,
  moons: readonly MoonCouplingInput[] = [],
): readonly MoonFootprint[] {
  if (bubble.shieldKind !== 'magnetosphere' || !moons.length) return [];
  const out: MoonFootprint[] = [];
  const absSpinS = Math.max(600, Math.abs(giantField.spinPeriodS));
  const omegaGiant = (2 * Math.PI) / absSpinS;

  for (const moon of moons) {
    const distM = Math.hypot(moon.positionM[0], moon.positionM[1], moon.positionM[2]);
    if (distM <= giantField.radiusM * 1.1 || distM >= bubble.magnetopauseRadiusM * 0.95) continue;

    const sample = fieldAtPoint(giantField, moon.positionM, 'all-poles');
    if (!sample.ok || sample.value.magnitudeT <= 1e-11) continue;

    const corotationSpeedMs = omegaGiant * distM;
    const relSpeedMs = Math.abs(corotationSpeedMs - moon.orbitalSpeedMs);
    const conductanceBoost = moon.volcanicOutgassingKgS > 10
      ? 2.2
      : moon.subsurfaceOcean
        ? 1.15
        : 0.45;
    const effectiveRadiusM = moon.radiusM * conductanceBoost;
    // source: Neubauer 1980 JGR 85, 1171 Alfven wing power P ~ (pi * R_eff^2 / mu0) * B^2 * v_rel * M_A (with Alfven Mach M_A ~ 0.25)
    const alfvenPowerW = (Math.PI * effectiveRadiusM * effectiveRadiusM / MU0)
      * (sample.value.magnitudeT ** 2)
      * relSpeedMs
      * 0.25;
    // source: Bagenal & Delamere 2011 JGR 116, A05209 Io plasma torus peak ~2000 cm^-3 at ~1000 kg/s outgassing
    const torusDensityCm3 = moon.volcanicOutgassingKgS > 0
      ? 2000 * ((moon.volcanicOutgassingKgS / 1000) ** 0.75) * ((5.9 * giantField.radiusM / distM) ** 2)
      : 0.5;

    const traced = traceFieldLine(giantField, moon.positionM, {
      level: 'all-poles',
      maxRadiusM: Math.max(distM * 1.5, bubble.magnetopauseRadiusM),
      maxSteps: 420,
    });

    out.push({
      moonId: moon.id,
      moonName: moon.name,
      alfvenPowerW,
      torusDensityCm3,
      orbitLShell: traced.ok ? traced.value.lShell : distM / giantField.radiusM,
      northFootDir: traced.ok ? traced.value.northFootDir : null,
      southFootDir: traced.ok ? traced.value.southFootDir : null,
    });
  }
  return out;
}

// source: Kivelson & Russell 1995 ch. 10 Van Allen inner proton & outer electron belts; Divine & Garrett 1983 Jovian belt scaling
export function radiationBeltsOf(
  worldField: FieldModel,
  bubble: WorldBubble,
  moonFootprints: readonly MoonFootprint[] = [],
): RadiationBeltModel {
  if (bubble.shieldKind !== 'magnetosphere' || bubble.magnetopauseRadii < 1.6) {
    return {
      present: false,
      maxTrappedLShell: 1,
      zones: [],
      doseAtPointSvYr: () => 0,
    };
  }

  const maxTrappedLShell = Math.max(1.3, 0.82 * bubble.magnetopauseRadii);
  const bRatioEarth = Math.max(0.01, worldField.surfaceEquatorialDipoleT / 3.05e-5);
  const zones: RadiationBeltZone[] = [];

  const innerPeakL = Math.min(0.45 * maxTrappedLShell, Math.max(1.35, 1.5 * (bRatioEarth ** 0.08)));
  if (innerPeakL > 1.2 && maxTrappedLShell > 1.8) {
    zones.push({
      name: 'inner-proton',
      peakLShell: innerPeakL,
      innerLShell: 1.12,
      outerLShell: Math.min(maxTrappedLShell, innerPeakL * 1.75),
      // source: Earth inner Van Allen belt unshielded dose ~150-400 Sv/yr, scaling with B_eq^1.1
      peakDoseSvYr: 240 * (bRatioEarth ** 1.05),
      characteristicEnergyMeV: 35 * (bRatioEarth ** 0.35),
    });
  }

  if (maxTrappedLShell > 3.2) {
    const outerPeakL = Math.min(0.68 * maxTrappedLShell, Math.max(3.2, 4.5 * (bRatioEarth ** 0.12)));
    zones.push({
      name: 'outer-electron',
      peakLShell: outerPeakL,
      innerLShell: Math.max(2.2, outerPeakL * 0.62),
      outerLShell: maxTrappedLShell,
      peakDoseSvYr: 180 * (bRatioEarth ** 0.95),
      characteristicEnergyMeV: 2.5 * (bRatioEarth ** 0.25),
    });
  }

  for (const fp of moonFootprints) {
    if (fp.torusDensityCm3 > 10 && fp.orbitLShell > 1.4 && fp.orbitLShell < maxTrappedLShell) {
      zones.push({
        name: 'moon-torus',
        peakLShell: fp.orbitLShell,
        innerLShell: Math.max(1.3, fp.orbitLShell * 0.6),
        outerLShell: Math.min(maxTrappedLShell, fp.orbitLShell * 2.1),
        // source: Divine & Garrett 1983 / Europa ~1970 Sv/yr at L=9.4 fed by Io torus at L=5.9
        peakDoseSvYr: 6200 * (fp.torusDensityCm3 / 2000) * (worldField.surfaceEquatorialDipoleT / 4.2e-4),
        characteristicEnergyMeV: 12,
      });
    }
  }

  const rP = worldField.radiusM;
  const axis = worldField.dipoleAxis;

  return {
    present: zones.length > 0,
    maxTrappedLShell,
    zones,
    doseAtPointSvYr(pointM: Vector3): number {
      const r = Math.hypot(pointM[0], pointM[1], pointM[2]);
      if (r <= rP * 1.01) return 0;
      const pHat: Vector3 = [pointM[0] / r, pointM[1] / r, pointM[2] / r];
      const sinMagLat = dot3(pHat, axis);
      const cos2 = Math.max(0.03, 1 - sinMagLat * sinMagLat);
      const lShell = (r / rP) / cos2;
      if (lShell <= 1.05 || lShell > maxTrappedLShell) return 0;
      const mirrorFactor = cos2 * cos2;
      let totalSvYr = 0;
      for (const z of zones) {
        const width = z.name === 'moon-torus' ? 0.55 : 0.34;
        const logDist = Math.log(lShell / z.peakLShell) / width;
        totalSvYr += z.peakDoseSvYr * Math.exp(-0.5 * logDist * logDist) * mirrorFactor;
      }
      return totalSvYr;
    },
  };
}

// source: src/kinds/aurora/field.ts ovalOf + Bertaux et al. 2005 Nature 435, 790 Martian crustal aurora + Clarke et al. 2002 moon footprints
export function auroralOvalOf(
  worldField: FieldModel,
  wind: StellarWindSample,
  bubble: WorldBubble,
  airSpecies: AuroralOval['airSpecies'] = 'air',
  moonFootprints: readonly MoonFootprint[] = [],
): AuroralOval {
  const rP = worldField.radiusM;
  const surfaceG = (G * worldField.profile.massKg) / (rP * rP);
  const scaleLow = 24.8 / Math.max(0.2, surfaceG);
  const altitudeRangeKm: readonly [number, number] = airSpecies === 'hydrogen'
    ? [Math.max(20, 70 * scaleLow), 1330 * scaleLow]
    : airSpecies === 'air'
      ? [80, 480]
      : [90, 300];
  const peakAltitudeKm = airSpecies === 'hydrogen' ? 250 * scaleLow : airSpecies === 'air' ? 115 : 135;

  const s = childOf(worldField.seed, 'land', 3);
  const substormPeriodS = 300 + 1500 * draw(s, 'field.aurora-storm');

  if (bubble.shieldKind === 'magnetosphere') {
    const { storm, open: openDeg, outer: outerDeg, colat: centerDeg } = ovalBand(bubble.magnetopauseRadii, wind.stormDrive);
    const isGiant = worldField.profile.bodyClass === 'gas-giant'
      || worldField.profile.bodyClass === 'sub-neptune'
      || worldField.profile.bodyClass === 'brown-dwarf';
    const widthDeg = (outerDeg - openDeg) * (isGiant ? 0.45 : 0.8);
    const windPowerW = ovalPowerW(bubble.magnetopauseRadii, rP, wind.protonDensityCm3, wind.speedKmS, wind.stormDrive);
    const moonPowerW = moonFootprints.reduce((sum, m) => sum + m.alfvenPowerW, 0);
    const totalPowerW = windPowerW + moonPowerW;
    const areaM2 = Math.max(
      1e6,
      4 * Math.PI * Math.sin((centerDeg * Math.PI) / 180) * rP * rP * ((widthDeg * Math.PI) / 180),
    );
    const energyFluxMwM2 = Math.min(900, (1e3 * totalPowerW) / areaM2);
    const electronEnergyKeV = Math.min(35, Math.max(3, 5 * ((worldField.surfaceEquatorialDipoleT / 3e-5) ** 0.3)));

    return {
      present: true,
      kind: 'global-oval',
      airSpecies,
      magneticAxis: worldField.dipoleAxis,
      polewardColatitudeDeg: openDeg,
      centerColatitudeDeg: centerDeg,
      equatorwardColatitudeDeg: outerDeg,
      widthDeg,
      antisunwardShiftDeg: isGiant ? 1.5 : 4.2 + 0.25 * storm,
      totalPowerW,
      energyFluxMwM2,
      electronEnergyKeV,
      altitudeRangeKm,
      peakAltitudeKm,
      substormPeriodS,
      crustalPatches: [],
      moonFootprints,
    };
  }

  if (worldField.regime === 'crustal-patches' && worldField.profile.surfacePressurePa >= 20) {
    const patches: CrustalAuroraPatch[] = worldField.subsurfaceDipoles.slice(0, 12).map(d => {
      const centerDir = unit3(d.positionM);
      const mNorm = Math.hypot(d.momentTm3[0], d.momentTm3[1], d.momentTm3[2]);
      const fluxScale = Math.min(18, 1.2 * (mNorm / Math.max(1e-12, (0.014 * rP) ** 3 * 1e-6)) * (0.5 + 0.5 * wind.stormDrive));
      return {
        centerDir,
        angularRadiusRad: 0.09,
        peakFluxMwM2: fluxScale,
      };
    });
    const totalPowerW = patches.reduce(
      (sum, p) => sum + (p.peakFluxMwM2 * 1e-3) * Math.PI * ((p.angularRadiusRad * rP) ** 2),
      0,
    );

    return {
      present: patches.length > 0,
      kind: 'crustal-patches',
      airSpecies,
      magneticAxis: [0, 0, 1],
      polewardColatitudeDeg: 0,
      centerColatitudeDeg: 0,
      equatorwardColatitudeDeg: 0,
      widthDeg: 0,
      antisunwardShiftDeg: 0,
      totalPowerW,
      energyFluxMwM2: patches.reduce((m, p) => Math.max(m, p.peakFluxMwM2), 0),
      electronEnergyKeV: 0.4,
      altitudeRangeKm,
      peakAltitudeKm,
      substormPeriodS,
      crustalPatches: patches,
      moonFootprints: [],
    };
  }

  return {
    present: false,
    kind: 'none',
    airSpecies,
    magneticAxis: worldField.dipoleAxis,
    polewardColatitudeDeg: 0,
    centerColatitudeDeg: 0,
    equatorwardColatitudeDeg: 0,
    widthDeg: 0,
    antisunwardShiftDeg: 0,
    totalPowerW: 0,
    energyFluxMwM2: 0,
    electronEnergyKeV: 0,
    altitudeRangeKm,
    peakAltitudeKm,
    substormPeriodS,
    crustalPatches: [],
    moonFootprints: [],
  };
}

// source: Watson et al. 1981 (src/universe/systems/air/escape.ts) XUV energy-limited loss + Gunell et al. 2018 A&A 614, L3 & Jakosky et al. 2018 MAVEN wind stripping
export function airLossToWind(
  bodyInput: InsideBodyInput,
  worldField: FieldModel,
  wind: StellarWindSample,
  bubble: WorldBubble,
): AtmosphericWindLoss {
  const rP = worldField.radiusM;
  const massKg = bodyInput.massKg;
  const surfaceG = (G * massKg) / (rP * rP);
  const vEscMs = Math.sqrt((2 * G * massKg) / rP);

  if (bodyInput.surfacePressurePa <= 0 && bodyInput.gasShare <= 0) {
    return {
      xuvLossKgS: 0,
      windSputteringKgS: 0,
      polarOutflowKgS: 0,
      totalLossKgS: 0,
      magneticProtectionFactor: 1,
      cumulativeLostKg: 0,
      cumulativeLostPa: 0,
      speciesShare: { H: 0, He: 0, C: 0, N: 0, O: 0 },
    };
  }

  const fluxEarth = Math.max(1e-5, bodyInput.insolationWm2 / 1361);
  const ageGyr = Math.max(1e-3, bodyInput.ageGyr);
  const xuvFractionNow = 1e-3 * (ageGyr <= 0.1 ? 1 : (ageGyr / 0.1) ** -1.23);
  // source: Tian et al. 2008 JGR 113, E05008 CO2/NO IR cooling suppresses hydrodynamic XUV escape in N2/O2/CO2 secondary airs by ~8e-4 vs H2 envelopes
  const secondaryCoolingFactor = bodyInput.gasShare > 1e-3 ? 1 : 8e-4;
  const xuvFluxWm2 = 0.1 * 1361 * fluxEarth * xuvFractionNow * secondaryCoolingFactor;
  const xuvLossKgS = (Math.PI * (rP ** 3) * xuvFluxWm2) / (G * massKg);

  const exobaseR = rP * 1.35;
  // source: Jakosky et al. 2018 Icarus 315, 146 MAVEN heavy-ion (O+/CO2+, ~16 m_p) solar-wind charge-exchange & pickup mass-loading (~2-4 kg/s unshielded)
  const windProtonFluxKgM2S = PROTON_KG * wind.protonDensityCm3 * 1e6 * (wind.speedKmS * 1e3);
  const gravityRetentionScale = Math.min(4, (11200 / Math.max(800, vEscMs)) ** 1.4);
  const unshieldedPickupKgS = 0.22 * 16 * Math.PI * exobaseR * exobaseR * windProtonFluxKgM2S * gravityRetentionScale;
  const windSputteringKgS = bubble.shieldKind === 'magnetosphere'
    ? unshieldedPickupKgS * 0.015
    : bubble.shieldKind === 'crustal-umbrellas'
      ? unshieldedPickupKgS * 0.72
      : unshieldedPickupKgS;

  // source: Gunell et al. 2018 polar cap ion outflow scales with open polar cap solid angle
  const polarOutflowKgS = bubble.shieldKind === 'magnetosphere'
    ? unshieldedPickupKgS * 0.35 * Math.min(1, 3 * bubble.openSkyShare)
    : 0;

  const totalLossKgS = xuvLossKgS + windSputteringKgS + polarOutflowKgS;
  const unshieldedTotal = xuvLossKgS + unshieldedPickupKgS;
  const magneticProtectionFactor = unshieldedTotal > 0 ? unshieldedTotal / Math.max(1e-12, totalLossKgS) : 1;

  const cumulativeShare = escapedShare(massKg / EARTH_KG, rP / EARTH_M, fluxEarth, ageGyr);
  const windIntegratedKg = (windSputteringKgS + polarOutflowKgS) * ageGyr * 1e9 * YEAR_S * 2.2;
  const xuvIntegratedKg = Math.min(0.25 * massKg, cumulativeShare * massKg * 1e-4);
  const cumulativeLostKg = xuvIntegratedKg + windIntegratedKg;
  const cumulativeLostPa = (cumulativeLostKg * surfaceG) / (4 * Math.PI * rP * rP);

  const hRich = bodyInput.gasShare > 0.01;
  const speciesShare = hRich
    ? { H: 0.84, He: 0.14, C: 0.006, N: 0.004, O: 0.01 }
    : vEscMs < 7000
      ? { H: 0.28, He: 0.04, C: 0.16, N: 0.14, O: 0.38 }
      : { H: 0.68, He: 0.12, C: 0.04, N: 0.04, O: 0.12 };

  return {
    xuvLossKgS,
    windSputteringKgS,
    polarOutflowKgS,
    totalLossKgS,
    magneticProtectionFactor,
    cumulativeLostKg,
    cumulativeLostPa,
    speciesShare,
  };
}

export function doseHandoffAtPlace(
  worldField: FieldModel,
  wind: StellarWindSample,
  directionOnBody: Vector3,
  hostGiant?: { readonly dipoleSurfaceT: number; readonly orbitRadiusM: number; readonly giantRadiusM: number },
): WorldMineralsDoseHandoff {
  const dir = unit3(directionOnBody);
  const localSample = fieldOnGround(worldField, dir);
  const localSurfaceFieldT = localSample.ok ? localSample.value.magnitudeT : 0;
  const effectiveShieldDipoleT = Math.max(worldField.surfaceEquatorialDipoleT, 0.5 * localSurfaceFieldT);
  const sinMagLat = worldField.surfaceEquatorialDipoleT > 0
    ? Math.max(-1, Math.min(1, dot3(rotateZ(dir, worldField.rotationAngleRad), worldField.dipoleAxis)))
    : 0;

  return {
    dipoleSurfaceT: effectiveShieldDipoleT,
    localSurfaceFieldT,
    magneticLatRad: Math.asin(sinMagLat),
    windDensityCm3: wind.protonDensityCm3,
    ...(hostGiant
      ? {
          hostGiantDipoleT: hostGiant.dipoleSurfaceT,
          hostOrbitRadii: hostGiant.orbitRadiusM / Math.max(1, hostGiant.giantRadiusM),
        }
      : {}),
  };
}
