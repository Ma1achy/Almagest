import { smoothstep01 as smooth } from '../../core/math/smooth';
import { luminositySunsFromRT, radiusSunsFromLT, temperatureKFromLR } from '../../core/physics/light/stellar';
import { lightSpeedMS, solarLuminosityW } from '../../core/physics/constants';
import { draw } from '../../core/random/chain';
import * as det from '../../core/math/det';
import { dwarf, life, redLight } from '../systems/bodies';
import { crustHeat } from '../systems/stars/compact';
import { gravityM3KgS2 as G } from '../../core/physics/orbits/period';
import { luminosity, SUN_KG, SUN_M, type Body } from '../systems/record';
import { kindLeft, left, type Gone } from '../systems/stars/remnant';

// source: IAU 2015 nominal solar luminosity (Prsa et al. 2016, AJ 152, 41).
export const SUN_WATTS = solarLuminosityW;
// source: hydrogen-burning minimum mass (Chabrier & Baraffe 2000, ARA&A 38, 337) and upper IMF cut.
export const MIN_STAR_MASS_SUNS = 0.075;
export const MAX_STAR_MASS_SUNS = 300;
const SPEED_OF_LIGHT_M_S = lightSpeedMS;

export type StellarLifeKind = 'not-yet' | 'being-born' | 'living' | 'dying' | 'what-is-left';

export type StellarStage =
  | 'unborn'
  | 'protostar'
  | 'pre-main-sequence'
  | 'main-sequence'
  | 'blue-dwarf'
  | 'subgiant'
  | 'red-giant'
  | 'helium-burning'
  | 'asymptotic-giant'
  | 'planetary-nebula'
  | 'supergiant'
  | 'wolf-rayet'
  | 'supernova'
  | 'white-dwarf'
  | 'neutron-star'
  | 'black-hole';

export interface StellarDates {
  readonly birthGyr: number;
  readonly mainSequenceGyr: number;
  readonly turnoffGyr: number;
  readonly giantTipGyr: number;
  readonly deathGyr: number;
}

export interface StellarPoint {
  readonly kind: StellarLifeKind;
  readonly stage: StellarStage;
  readonly ageGyr: number;
  readonly initialMassSuns: number;
  readonly metalsDex: number;
  readonly massSuns: number;
  readonly cumulativeLossSuns: number;
  readonly massLossSunsPerYr: number;
  readonly luminositySuns: number;
  readonly redLightSuns: number;
  readonly radiusSuns: number;
  readonly temperatureK: number;
  readonly remnantKind: Gone['kind'];
  readonly finalRemnantMassSuns: number;
  readonly dates: StellarDates;
}

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

// source: Shenar et al. (2020, A&A 639, L6), metallicity-dependent Wolf-Rayet minimum initial mass.
export function wolfRayetMinMassSuns(metalsDex: number): number {
  return clamp(27 * det.pow10(-0.45 * clamp(metalsDex, -2.5, 0.5)), 18, 85);
}

// source: Hurley, Pols & Tout (2000, MNRAS 315, 543) nuclear lifetime with massive-star Eddington floor (2.8 Myr) and metallicity opacity scaling.
export function stellarDates(initialMassSuns: number, metalsDex: number, deathOverrideGyr?: number): StellarDates {
  const m = clamp(initialMassSuns, MIN_STAR_MASS_SUNS, MAX_STAR_MASS_SUNS);
  const z = clamp(metalsDex, -3, 0.5);
  const baseLifeGyr = (life(m) + 0.0028 * smooth(16, 65, m)) * det.pow10(0.05 * z);
  const deathGyr = deathOverrideGyr !== undefined ? Math.max(1e-5, deathOverrideGyr) : baseLifeGyr;
  // source: Hayashi (1961) / Palla & Stahler (1999) Kelvin-Helmholtz contraction timescale, bounded to 2% of total life.
  const preMsGyr = Math.min(0.02 * deathGyr, clamp(0.035 * det.pow(m, -1.75), 8e-5, 0.16));
  const turnoffShare = m < 0.35 ? 0.975 : m < 8 ? 0.87 : 0.885;
  const turnoffGyr = deathGyr * turnoffShare;
  const postGyr = deathGyr - turnoffGyr;
  const giantTipGyr = m < 0.35 ? turnoffGyr + 0.6 * postGyr : m < 8 ? turnoffGyr + 0.994 * postGyr : turnoffGyr + 0.62 * postGyr;
  return {
    birthGyr: 0,
    mainSequenceGyr: preMsGyr,
    turnoffGyr,
    giantTipGyr,
    deathGyr,
  };
}

// source: Hurley, Pols and Tout (2000), shares of the time after the main sequence: subgiant, giant branch, helium burning, second giant branch, planetary nebula.
const LATE_SHARES = [0, 0.30, 0.73, 0.91, 0.996, 1] as const;
const coreFalls = (postGyr: number) => 1 - Math.min(0.0005, 1e-7 / postGyr);
export function stageEdgesGyr({ initialMassSuns: m, metalsDex, dates }: StellarPoint): number[] {
  const postGyr = Math.max(1e-9, dates.deathGyr - dates.turnoffGyr);
  const shares = m < 0.35 ? [0, 1, 1] : m < 8 ? LATE_SHARES : [0, ...m >= wolfRayetMinMassSuns(metalsDex) ? [0.65] : [], coreFalls(postGyr), 1];
  return shares.map(x => dates.turnoffGyr + x * postGyr);
}

// source: Tout et al. (1996, MNRAS 281, 257) ZAMS metallicity scaling anchored on bodies.ts dwarf(m).
function zamsBaseline(massSuns: number, metalsDex: number): { luminositySuns: number; radiusSuns: number } {
  const z = clamp(metalsDex, -3, 0.5);
  const d = dwarf(massSuns);
  const baseL = luminositySunsFromRT(d.radius, d.temperature);
  return {
    luminositySuns: baseL * det.pow10(-0.08 * z),
    radiusSuns: d.radius * det.pow10(0.04 * z),
  };
}

// source: Paczynski (1970, Acta Astron. 20, 47) degenerate-core steep giant brightening, satisfying Renzini & Buzzoni (1986) fuel integral.
function giantClimb(baseLum: number, tipLum: number, share: number): number {
  const u = clamp(share, 0, 1);
  const shaped = 0.22 * u + 0.78 * det.pow(u, 3.2);
  return baseLum * det.exp(det.log(Math.max(tipLum / Math.max(baseLum, 1e-9), 1)) * shaped);
}

// source: Hayashi forbidden-zone effective temperature of convective giants (Hurley, Pols & Tout 2000, eq. 38-46).
function hayashiTemperatureK(luminositySuns: number, massSuns: number, metalsDex: number): number {
  const logL = det.log(Math.max(luminositySuns, 0.1)) / det.log(10);
  const zShift = -160 * clamp(metalsDex, -2.5, 0.5);
  const massShift = 220 * det.log(Math.max(massSuns, 0.4)) / det.log(10);
  return clamp(5250 - 470 * logL + zShift + massShift, 2850, 5600);
}

interface TrackFrame {
  readonly ageGyr: number;
  readonly m0: number;
  readonly z: number;
  readonly remnantKind: Gone['kind'];
  readonly finalRemnantMassSuns: number;
  readonly dates: StellarDates;
}

function makePoint(
  frame: TrackFrame,
  kind: StellarLifeKind,
  stage: StellarStage,
  massSuns: number,
  lossRateSunsPerYr: number,
  luminositySuns: number,
  radiusSuns: number,
  temperatureK: number,
): StellarPoint {
  return {
    kind,
    stage,
    ageGyr: frame.ageGyr,
    initialMassSuns: frame.m0,
    metalsDex: frame.z,
    massSuns,
    cumulativeLossSuns: kind === 'not-yet' ? 0 : Math.max(0, frame.m0 - massSuns),
    massLossSunsPerYr: lossRateSunsPerYr,
    luminositySuns,
    redLightSuns: radiusSuns > 0 && temperatureK > 0 ? redLight(radiusSuns, temperatureK) : 0,
    radiusSuns,
    temperatureK,
    remnantKind: frame.remnantKind,
    finalRemnantMassSuns: frame.finalRemnantMassSuns,
    dates: frame.dates,
  };
}

export function stellarTrack(
  initialMassSuns: number,
  metalsDex: number,
  ageGyr: number,
  remnantChance = 0.5,
  deathOverrideGyr?: number,
): StellarPoint {
  const m0 = clamp(initialMassSuns, MIN_STAR_MASS_SUNS, MAX_STAR_MASS_SUNS);
  const z = clamp(metalsDex, -3, 0.5);
  const dates = stellarDates(m0, z, deathOverrideGyr);
  const remnantKind = kindLeft(m0);
  const finalRemnantMassSuns = left(m0, z, remnantChance);
  const frame: TrackFrame = { ageGyr, m0, z, remnantKind, finalRemnantMassSuns, dates };

  if (ageGyr < 0) {
    return makePoint(frame, 'not-yet', 'unborn', 0, 0, 0, 0, 0);
  }

  const zams = zamsBaseline(m0, z);
  // source: Gough (1981, Solar Physics 74, 21) main-sequence brightening: 0.72 L_0 at ZAMS to 1.42 L_0 at TAMS.
  const zamsLum = zams.luminositySuns * 0.72;
  const zamsRad = zams.radiusSuns * 0.89;

  if (ageGyr < dates.mainSequenceGyr) {
    const u = clamp(ageGyr / Math.max(dates.mainSequenceGyr, 1e-9), 0, 1);
    const stage: StellarStage = u < 0.18 ? 'protostar' : 'pre-main-sequence';
    // source: Hayashi track contraction at ~3200-4500 K followed by Henyey radiative rise to ZAMS.
    const radiusSuns = zamsRad * (1 + 4.2 * det.pow(1 - u, 1.8));
    const luminositySuns = zamsLum * (0.45 + 0.55 * u + 2.4 * det.pow(1 - u, 2.4) * smooth(0.05, 0.3, u));
    const temperatureK = Math.min(50000, temperatureKFromLR(luminositySuns, radiusSuns));
    const lossRate = 1e-9 * m0 * (1 - u);
    const lost = Math.min(0.002 * m0, lossRate * ageGyr * 1e9 * 0.5);
    return makePoint(frame, 'being-born', stage, m0 - lost, lossRate, luminositySuns, radiusSuns, temperatureK);
  }

  // source: Vink, de Koter & Lamers (2001, A&A 369, 574) line-driven main-sequence wind scaling with Z^0.7.
  const msSpanGyr = Math.max(1e-9, dates.turnoffGyr - dates.mainSequenceGyr);
  const msWindShare = m0 < 8 ? 0.004 * m0 : clamp(0.035 * det.pow(m0 / 10, 0.85) * det.pow10(0.7 * z), 0, 0.45);
  const tamsMassSuns = Math.max(finalRemnantMassSuns, m0 * (1 - msWindShare));
  const tamsLum = zams.luminositySuns * (1.42 + 0.25 * smooth(1.5, 12, m0));
  const tamsRad = zams.radiusSuns * (1.28 + 0.45 * smooth(1.5, 20, m0));

  if (ageGyr <= dates.turnoffGyr) {
    const u = clamp((ageGyr - dates.mainSequenceGyr) / msSpanGyr, 0, 1);
    const luminositySuns = zams.luminositySuns * (0.72 + 0.44 * u + (tamsLum / Math.max(zams.luminositySuns, 1e-12) - 1.16) * u * u);
    const radiusSuns = zams.radiusSuns * (0.89 + 0.22 * u + (tamsRad / Math.max(zams.radiusSuns, 1e-12) - 1.11) * u * u);
    const temperatureK = Math.min(55000, temperatureKFromLR(luminositySuns, radiusSuns));
    const lost = (m0 - tamsMassSuns) * (0.6 * u + 0.4 * u * u);
    const lossRate = (m0 - tamsMassSuns) * (0.6 + 0.8 * u) / (msSpanGyr * 1e9);
    return makePoint(frame, 'living', 'main-sequence', m0 - lost, lossRate, luminositySuns, radiusSuns, temperatureK);
  }

  // source: Serenelli et al. (2017) TRGB ~2300 Lsun and Vassiliadis & Wood (1993) AGB tip ~3400 M^1.12 Lsun (~1-3 AU).
  const rgbTipLum = m0 < 2 ? 2300 * det.pow10(0.08 * z) : tamsLum * 2.2 + 160 * det.pow(m0, 2.2);
  const agbTipLum = clamp(3400 * det.pow(m0, 1.12) * det.pow10(0.06 * z), 2600, 48000);
  const supergiantLum = Math.max(tamsLum * 1.9, 1.4e4 * det.pow(m0 / 8, 1.75));

  if (ageGyr <= dates.deathGyr) {
    // source: Adams, Laughlin & Graves (2004, Rev. Mod. Phys. 69, 337) blue-dwarf stage of fully convective M-dwarfs (M < 0.35 Msun).
    if (m0 < 0.35) {
      const span = Math.max(1e-9, dates.deathGyr - dates.turnoffGyr);
      const u = clamp((ageGyr - dates.turnoffGyr) / span, 0, 1);
      const massSuns = tamsMassSuns - (tamsMassSuns - finalRemnantMassSuns) * u * u;
      const luminositySuns = tamsLum * (1 + 1.8 * u * (1 - 0.5 * u));
      const radiusSuns = tamsRad * (1 - 0.75 * u * u);
      const temperatureK = Math.min(40000, temperatureKFromLR(luminositySuns, radiusSuns));
      const lossRate = 2 * (tamsMassSuns - finalRemnantMassSuns) * u / (span * 1e9);
      return makePoint(frame, 'dying', 'blue-dwarf', massSuns, lossRate, luminositySuns, radiusSuns, temperatureK);
    }

    if (m0 < 8) {
      const postSpan = Math.max(1e-9, dates.deathGyr - dates.turnoffGyr);
      const w = clamp((ageGyr - dates.turnoffGyr) / postSpan, 0, 1);
      // source: Hurley, Pols & Tout (2000) fractional post-MS durations for subgiant, RGB, core He burning, AGB, and planetary nebula.
      const rgbMassEnd = Math.max(finalRemnantMassSuns, tamsMassSuns - 0.22 * (tamsMassSuns - finalRemnantMassSuns));
      const hebLum = Math.max(48 * det.pow10(-0.06 * z), tamsLum * 2.6);

      const clumpTemperatureK = (suns: number) => clamp(hayashiTemperatureK(hebLum, suns, z) + 280 + 1800 * smooth(-0.8, -2.2, z) * smooth(1.6, 0.7, m0), 4200, 12000);
      const agbTemperatureK = (light: number, suns: number, u: number) => Math.max(2650, hayashiTemperatureK(light, suns, z) - 180 * u);
      let stage: StellarStage;
      let luminositySuns: number;
      let temperatureK: number;
      let radiusSuns: number;
      let massSuns: number;
      let lossRate: number;

      if (w < 0.30) {
        stage = 'subgiant';
        const u = w / 0.30;
        massSuns = tamsMassSuns - 0.02 * (tamsMassSuns - finalRemnantMassSuns) * u;
        luminositySuns = tamsLum * (1 + 1.1 * u * u);
        const tamsTemp = temperatureKFromLR(tamsLum, tamsRad);
        const baseGiantTemp = hayashiTemperatureK(tamsLum * 2.1, massSuns, z);
        temperatureK = tamsTemp + (baseGiantTemp - tamsTemp) * smooth(0, 1, u);
        radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
        lossRate = 0.02 * (tamsMassSuns - finalRemnantMassSuns) / (0.30 * postSpan * 1e9);
      } else if (w < 0.73) {
        stage = 'red-giant';
        const u = (w - 0.30) / 0.43;
        const startMass = tamsMassSuns - 0.02 * (tamsMassSuns - finalRemnantMassSuns);
        // source: Reimers (1975) mass loss concentrated near the RGB tip.
        massSuns = startMass - (startMass - rgbMassEnd) * det.whole(u, 4);
        luminositySuns = giantClimb(tamsLum * 2.1, rgbTipLum, u);
        temperatureK = hayashiTemperatureK(luminositySuns, massSuns, z);
        radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
        lossRate = 4 * (startMass - rgbMassEnd) * det.whole(u, 3) / (0.43 * postSpan * 1e9);
      } else if (w < 0.91) {
        stage = 'helium-burning';
        const u = (w - 0.73) / 0.18;
        const endMass = rgbMassEnd - 0.04 * (rgbMassEnd - finalRemnantMassSuns);
        massSuns = rgbMassEnd - (rgbMassEnd - endMass) * u;
        luminositySuns = hebLum * (1 + 0.35 * u * u);
        temperatureK = clumpTemperatureK(massSuns);
        radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
        lossRate = (rgbMassEnd - endMass) / (0.18 * postSpan * 1e9);
      } else if (w < 0.996) {
        stage = 'asymptotic-giant';
        const u = (w - 0.91) / 0.086;
        const startMass = rgbMassEnd - 0.04 * (rgbMassEnd - finalRemnantMassSuns);
        const pnStartMass = finalRemnantMassSuns + 0.015 * (startMass - finalRemnantMassSuns);
        // source: Vassiliadis & Wood (1993, ApJ 413, 641) AGB superwind near tip.
        massSuns = startMass - (startMass - pnStartMass) * det.whole(u, 5);
        luminositySuns = giantClimb(hebLum * 1.35, agbTipLum, u);
        const apart = clumpTemperatureK(startMass) - agbTemperatureK(hebLum * 1.35, startMass, 0);
        temperatureK = agbTemperatureK(luminositySuns, massSuns, u) + apart * (1 - smooth(0, 0.3, u));
        radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
        lossRate = 5 * (startMass - pnStartMass) * det.whole(u, 4) / (0.086 * postSpan * 1e9);
      } else {
        stage = 'planetary-nebula';
        const u = (w - 0.996) / 0.004;
        const startMass = finalRemnantMassSuns + 0.015 * 0.96 * (rgbMassEnd - finalRemnantMassSuns);
        massSuns = startMass - (startMass - finalRemnantMassSuns) * u;
        luminositySuns = agbTipLum * (1 - 0.75 * u * u);
        const coolestK = agbTemperatureK(agbTipLum, startMass, 1);
        temperatureK = coolestK * det.exp(det.log(110000 / coolestK) * smooth(0, 1, u));
        radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
        lossRate = (startMass - finalRemnantMassSuns) / Math.max(1e-3, 0.004 * postSpan * 1e9);
      }

      return makePoint(frame, 'dying', stage, massSuns, lossRate, luminositySuns, radiusSuns, temperatureK);
    }

    const postSpan = Math.max(1e-9, dates.deathGyr - dates.turnoffGyr);
    const w = clamp((ageGyr - dates.turnoffGyr) / postSpan, 0, 1);
    const hasWolfRayet = m0 >= wolfRayetMinMassSuns(z);
    // source: Sukhbold et al. (2016, ApJ 821, 38) pre-supernova core and envelope masses before collapse.
    const preSnMassSuns = m0 < 20
      ? Math.max(finalRemnantMassSuns + 3.5, tamsMassSuns * (hasWolfRayet ? 0.45 : 0.78))
      : Math.max(finalRemnantMassSuns * 1.08, tamsMassSuns * (hasWolfRayet ? 0.48 : 0.72));
    const wrStart = hasWolfRayet ? 0.65 : 0.9995;
    const snStart = coreFalls(postSpan);
    const snWindowShare = 1 - snStart;

    if (w >= snStart) {
      const u = clamp((w - snStart) / Math.max(snWindowShare, 1e-12), 0, 1);
      const massSuns = preSnMassSuns - (preSnMassSuns - finalRemnantMassSuns) * smooth(0, 1, u);
      // source: Type II / Ib / Ic core-collapse bolometric peak ~10^9 Lsun with 56Ni/56Co decay tail.
      const luminositySuns = 1.2e9 * det.exp(-4.5 * u) + supergiantLum * (1 - u);
      const temperatureK = 18000 * det.exp(-1.1 * u) + 5000;
      const radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
      const lossRate = (preSnMassSuns - finalRemnantMassSuns) / Math.max(1, snWindowShare * postSpan * 1e9);
      return makePoint(frame, 'dying', 'supernova', massSuns, lossRate, luminositySuns, radiusSuns, temperatureK);
    }

    if (hasWolfRayet && w >= wrStart) {
      const u = (w - wrStart) / (snStart - wrStart);
      const sgEndMass = tamsMassSuns - 0.55 * (tamsMassSuns - preSnMassSuns);
      const massSuns = sgEndMass - (sgEndMass - preSnMassSuns) * u;
      // source: Nugis & Lamers (2000, A&A 360, 227) Wolf-Rayet mass-luminosity and hot compact core temperatures.
      const luminositySuns = supergiantLum * (0.95 + 0.2 * u);
      const temperatureK = 48000 + 48000 * u;
      const radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
      const lossRate = (sgEndMass - preSnMassSuns) / ((snStart - wrStart) * postSpan * 1e9);
      return makePoint(frame, 'dying', 'wolf-rayet', massSuns, lossRate, luminositySuns, radiusSuns, temperatureK);
    }

    const u = w / wrStart;
    const sgEndMass = hasWolfRayet ? tamsMassSuns - 0.55 * (tamsMassSuns - preSnMassSuns) : preSnMassSuns;
    const massSuns = tamsMassSuns - (tamsMassSuns - sgEndMass) * u * u;
    const luminositySuns = tamsLum + (supergiantLum - tamsLum) * smooth(0, 1, u);
    const tamsTemp = temperatureKFromLR(tamsLum, tamsRad);
    const rsgTemp = clamp(3600 + 250 * z, 3200, 4400);
    const temperatureK = tamsTemp * det.exp(det.log(rsgTemp / Math.max(tamsTemp, 3200)) * smooth(0, 1, u));
    const radiusSuns = radiusSunsFromLT(luminositySuns, temperatureK);
    const lossRate = 2 * (tamsMassSuns - sgEndMass) * u / (wrStart * postSpan * 1e9);
    return makePoint(frame, 'dying', 'supergiant', massSuns, lossRate, luminositySuns, radiusSuns, temperatureK);
  }

  // source: remnant.ts Mestel (1952) WD cooling, crustHeat NS cooling, and Schwarzschild horizon radius.
  const sinceGyr = Math.max(1e-6, ageGyr - dates.deathGyr);
  const massKg = finalRemnantMassSuns * SUN_KG;
  if (remnantKind === 'black hole') {
    const radiusSuns = (2 * G * massKg / (SPEED_OF_LIGHT_M_S * SPEED_OF_LIGHT_M_S)) / SUN_M;
    return makePoint(frame, 'what-is-left', 'black-hole', finalRemnantMassSuns, 0, 0, radiusSuns, 0);
  }
  if (remnantKind === 'neutron star') {
    const radiusSuns = 12000 / SUN_M;
    const temperatureK = crustHeat(sinceGyr * 1e9);
    const luminositySuns = luminositySunsFromRT(radiusSuns, temperatureK);
    return makePoint(frame, 'what-is-left', 'neutron-star', finalRemnantMassSuns, 0, luminositySuns, radiusSuns, temperatureK);
  }
  // source: Nauenberg (1972) white-dwarf mass-radius law and Mestel (1952) cooling law, matching remnant.ts.
  const x = det.pow(finalRemnantMassSuns / 1.454, 2 / 3);
  const radiusSuns = 0.01125 * Math.sqrt(Math.max(1e-6, 1 / x - x));
  const luminositySuns = det.pow(0.0088 * det.pow(finalRemnantMassSuns, 5 / 7) / sinceGyr, 1.4);
  const temperatureK = Math.min(1e5, temperatureKFromLR(luminositySuns, radiusSuns));
  return makePoint(frame, 'what-is-left', 'white-dwarf', finalRemnantMassSuns, 0, luminositySuns, radiusSuns, temperatureK);
}

export const chanceLeft = (star: Body) => star.seed === undefined ? 0.5 : draw(star.seed, 'star.left');

function inferInitialMassSuns(bodyToday: Body, ageTodayGyr: number, metalsDex: number): {
  initialMassSuns: number;
  remnantChance: number;
  deathOverrideGyr?: number;
} {
  if (bodyToday.gone) {
    const born = clamp(bodyToday.gone.born, MIN_STAR_MASS_SUNS, MAX_STAR_MASS_SUNS);
    const massSuns = bodyToday.mass / SUN_KG;
    const remnantChance = bodyToday.gone.kind === 'neutron star' ? clamp((massSuns - 1.2) / 0.4, 0, 1) : 0.5;
    const deathOverrideGyr = Math.max(1e-5, ageTodayGyr - bodyToday.gone.since);
    return { initialMassSuns: born, remnantChance, deathOverrideGyr };
  }
  const massTodaySuns = clamp(bodyToday.mass / SUN_KG, MIN_STAR_MASS_SUNS, MAX_STAR_MASS_SUNS);
  const base = stellarTrack(massTodaySuns, metalsDex, Math.max(0, ageTodayGyr));
  if (base.kind === 'living' || base.kind === 'being-born') {
    const restored = clamp(massTodaySuns / Math.max(0.4, base.massSuns / base.initialMassSuns), MIN_STAR_MASS_SUNS, MAX_STAR_MASS_SUNS);
    return { initialMassSuns: restored, remnantChance: chanceLeft(bodyToday) };
  }
  const radiusSuns = bodyToday.radius / SUN_M;
  const isSwollen = radiusSuns > 2.2 * det.pow(massTodaySuns, 0.75);
  const deathOverrideGyr = isSwollen ? Math.max(ageTodayGyr / 0.94, 1e-4) : Math.max(ageTodayGyr / 0.78, 1e-4);
  return { initialMassSuns: massTodaySuns, remnantChance: chanceLeft(bodyToday), deathOverrideGyr };
}

export const starBodyAtAge = (bodyToday: Body, ageTodayGyr: number, metalsDex: number, askedAgeGyr: number): StellarPoint =>
  lifeOfStar(bodyToday, ageTodayGyr, metalsDex)(askedAgeGyr);

// source: OURS, what a star is today and how it began are worked out once, whatever ages are asked for
export function lifeOfStar(bodyToday: Body, ageTodayGyr: number, metalsDex: number): (askedAgeGyr: number) => StellarPoint {
  const { initialMassSuns, remnantChance, deathOverrideGyr } = inferInitialMassSuns(bodyToday, ageTodayGyr, metalsDex);
  const todayPoint = stellarTrack(initialMassSuns, metalsDex, ageTodayGyr, remnantChance, deathOverrideGyr);
  const todayMassSuns = bodyToday.mass / SUN_KG;
  const todayRadiusSuns = bodyToday.radius / SUN_M;
  const todayLuminositySuns = luminosity(bodyToday) / SUN_WATTS;
  return askedAgeGyr => {
    const point = askedAgeGyr === ageTodayGyr ? todayPoint : stellarTrack(initialMassSuns, metalsDex, askedAgeGyr, remnantChance, deathOverrideGyr);
    if (askedAgeGyr === ageTodayGyr) {
      return {
        ...point,
        massSuns: todayMassSuns,
        cumulativeLossSuns: Math.max(0, initialMassSuns - todayMassSuns),
        radiusSuns: todayRadiusSuns,
        temperatureK: bodyToday.temperature,
        luminositySuns: todayLuminositySuns,
        redLightSuns: bodyToday.temperature > 0 ? redLight(todayRadiusSuns, bodyToday.temperature) : 0,
      };
    }

    if (point.kind === 'not-yet' || todayPoint.radiusSuns <= 0 || point.kind === 'what-is-left' !== (todayPoint.kind === 'what-is-left')) return point;

    const massScale = todayPoint.massSuns > 0 ? todayMassSuns / todayPoint.massSuns : 1;
    const radiusScale = todayRadiusSuns / todayPoint.radiusSuns;
    const tempScale = todayPoint.temperatureK > 0 && bodyToday.temperature > 0 ? bodyToday.temperature / todayPoint.temperatureK : 1;
    const { turnoffGyr, deathGyr } = point.dates;
    const fromGyr = Math.max(turnoffGyr, ageTodayGyr);
    const lateGyr = todayPoint.kind === 'dying' ? Math.abs(askedAgeGyr - ageTodayGyr) : askedAgeGyr - fromGyr;
    const fade = point.kind === 'what-is-left' ? 1 : 1 - smooth(0, 0.35 * Math.max(1e-6, deathGyr - turnoffGyr), lateGyr);
    const kM = 1 + (massScale - 1) * fade;
    const kR = 1 + (radiusScale - 1) * fade;
    const kT = 1 + (tempScale - 1) * fade;

    const massSuns = Math.min(initialMassSuns, point.massSuns * kM);
    const radiusSuns = point.radiusSuns * kR;
    const temperatureK = point.temperatureK * kT;
    const luminositySuns = temperatureK > 0 ? luminositySunsFromRT(radiusSuns, temperatureK) : 0;

    return {
      ...point,
      massSuns,
      cumulativeLossSuns: Math.max(0, initialMassSuns - massSuns),
      radiusSuns,
      temperatureK,
      luminositySuns,
      redLightSuns: temperatureK > 0 ? redLight(radiusSuns, temperatureK) : 0,
    };
  };
}
