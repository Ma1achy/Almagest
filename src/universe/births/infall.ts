import { solarLuminosityW } from '../../core/physics/constants';
import { draw } from '../../core/random/chain';
import { SECOND, YEAR_S, window, words, type Moment } from '../time/clock';
import * as det from '../../core/math/det';
import { clamp, smooth } from '../systems/chance';
import { AU, SUN_KG, SUN_M } from '../systems/record';
import { gravityM3KgS2 as G } from '../../core/physics/orbits/period';
import type { CloudCoreState, InfallState, JetKnot, ProtostellarJetState, YsoClass } from './types';

const SUN_W = solarLuminosityW;
const DEG_RAD = Math.PI / 180;
// source: Konyves et al. 2015, A&A 584, A91 (arXiv:1507.05926), star-to-core mass efficiency ~0.40
export const CORE_TO_STAR_EFFICIENCY = 0.40;
// source: Fischer et al. 2017, ApJ 840, 69 (arXiv:1704.05847), Orion envelope depletion half-life and infall timescale
const ENVELOPE_HALF_LIFE_MYR = 0.11;
const INFALL_FREEFALL_YEARS = 2.2e4;

export function cloudCoreAt(totalTargetStarsKg: number, dustToGasRatio: number, ageMyr: number): CloudCoreState {
  const coreMassKg = totalTargetStarsKg / CORE_TO_STAR_EFFICIENCY;
  const dustMassKg = coreMassKg * (dustToGasRatio / (1 + dustToGasRatio));
  const gasMassKg = coreMassKg - dustMassKg;
  // source: Andre et al. 2014 (arXiv:1312.6232) & Arzoumanian et al. 2019 (arXiv:1810.00721), 0.10 pc filaments, ~0.04 pc Plummer cores
  const filamentWidthPc = 0.10;
  const massSuns = totalTargetStarsKg / SUN_KG;
  const baseRadiusAu = 8200 * det.pow(Math.max(massSuns, 0.08), 0.38);
  // source: Konyves et al. 2015, prestellar core lifetime ~1.2 Myr before singular isothermal collapse at ageMyr = 0
  const freeFallMyr = 1.2 * det.pow(Math.max(massSuns, 0.08), -0.25);
  const collapseProgressShare = ageMyr >= 0 ? 1 : clamp(1 + ageMyr / freeFallMyr, 0, 1);
  const coreRadiusAu = ageMyr >= 0
    ? baseRadiusAu * 0.3
    : baseRadiusAu * (1 - 0.7 * collapseProgressShare * collapseProgressShare);
  return {
    filamentWidthPc,
    coreRadiusAu,
    coreMassKg,
    gasMassKg,
    dustMassKg,
    freeFallMyr,
    collapseProgressShare,
  };
}

export function ysoClassAt(ageMyr: number, discLifetimeMyr: number): YsoClass {
  if (ageMyr < 0) return 'starless-core';
  // source: Dunham et al. 2015, ApJS 220, 11 (arXiv:1508.03199), Gould Belt YSO class durations
  const c0End = 0.15, c1End = 0.50, flatEnd = 0.90;
  if (ageMyr < c0End) return 'class-0';
  if (ageMyr < c1End) return 'class-I';
  if (ageMyr < Math.min(flatEnd, 0.85 * discLifetimeMyr)) return 'flat';
  if (ageMyr >= discLifetimeMyr) return 'class-III';
  // source: Owen et al. 2013, MNRAS 436, 1430 (arXiv:1309.0508), rapid inside-out clearing in final ~10% of disc life
  if (ageMyr >= 0.90 * discLifetimeMyr) return 'transition';
  return 'class-II';
}

function outburstFactorAt(seed: number, moment: Moment, ysoClass: YsoClass): number {
  if (ysoClass !== 'class-0' && ysoClass !== 'class-I' && ysoClass !== 'flat' && ysoClass !== 'class-II') return 1;
  // source: Fischer et al. 2022, Protostars & Planets VII (arXiv:2203.11257), episodic bursts every ~2400 yr (Class 0), ~8000 yr (Class I), ~1e5 yr (Class II)
  const cadenceYears = ysoClass === 'class-0' ? 2400 : ysoClass === 'class-I' ? 8000 : ysoClass === 'flat' ? 25000 : 100000;
  const slotSteps = BigInt(cadenceYears) * BigInt(YEAR_S) * SECOND;
  const win = window(moment, slotSteps);
  const [lo, hi] = words(win.number);
  const slotSeed = (seed ^ lo ^ Math.imul(hi, 0x9e3779b1)) >>> 0;
  const burstPhase = 0.05 + 0.85 * draw(slotSeed, 'birth.burst.when');
  const elapsedYears = (win.share - burstPhase) * cadenceYears;
  if (elapsedYears < 0 || elapsedYears > 90) return 1;
  const peakBoost = 12 + 48 * draw(slotSeed, 'birth.burst.peak');
  const rise = clamp(elapsedYears / 1.2, 0, 1);
  const decay = det.exp(-Math.max(0, elapsedYears - 1.2) / 22);
  return 1 + (peakBoost - 1) * rise * decay;
}

export function infallStateAt(
  seed: number,
  targetStarKg: number,
  currentStarKg: number,
  starRadiusM: number,
  ageMyr: number,
  discScaleAu: number,
  ysoClass: YsoClass,
  moment: Moment,
): InfallState {
  if (ageMyr < 0 || ysoClass === 'class-III' || ysoClass === 'transition') {
    return {
      active: false,
      envelopeMassKg: 0,
      envelopeRadiusAu: 0,
      centrifugalRadiusAu: discScaleAu,
      infallKgPerS: 0,
      accretionLuminosityWatts: 0,
      outburstFactor: 1,
      cavityHalfAngleRad: 80 * DEG_RAD,
      streamers: [],
    };
  }
  const initialEnvelopeKg = Math.max(0, targetStarKg / CORE_TO_STAR_EFFICIENCY - targetStarKg * 0.13);
  const halfLife = ENVELOPE_HALF_LIFE_MYR;
  const envelopeStage = ysoClass === 'class-0' || ysoClass === 'class-I' || ysoClass === 'flat';
  const envelopeMassKg = !envelopeStage || ageMyr > 12 * halfLife ? 0 : initialEnvelopeKg * det.pow(0.5, ageMyr / halfLife);
  const active = envelopeStage && envelopeMassKg > 1e-3 * targetStarKg;
  // source: Fischer et al. 2017 (arXiv:1704.05847), M_dot = M_env * sqrt((M_env + M_*) / M_sun) / 2.2e4 yr
  const baseInfallKgPerS = active
    ? (envelopeMassKg * Math.sqrt((envelopeMassKg + currentStarKg) / SUN_KG)) / (INFALL_FREEFALL_YEARS * YEAR_S)
    : 0;
  const outburstFactor = outburstFactorAt(seed, moment, ysoClass);
  const infallKgPerS = baseInfallKgPerS * (0.85 + 0.15 * outburstFactor);
  // source: Fischer et al. 2017, L_acc = 0.8 G M_* M_dot / R_*
  const accretionLuminosityWatts = 0.8 * G * currentStarKg * (baseInfallKgPerS * outburstFactor) / Math.max(starRadiusM, 0.2 * SUN_M);
  // source: Frank et al. 2014 (arXiv:1402.3553), cavity full angle 20-50 deg (Class 0), 80-120 deg (Class I), 100-160 deg (Class II)
  const cavityHalfAngleRad = DEG_RAD * (16 + 62 * smooth(0, 0.9, ageMyr));
  const envelopeRadiusAu = active ? 2400 * (0.45 + 0.55 * det.pow(0.5, ageMyr / (3 * halfLife))) : 0;
  const centrifugalRadiusAu = clamp(0.85 * discScaleAu, 12, 320);
  const streamers = active
    ? [0, 1, 2].map(k => ({
        landAu: centrifugalRadiusAu * (0.85 + 0.55 * draw(seed, 'birth.stream.land', k)),
        phaseRad: 2 * Math.PI * draw(seed, 'birth.stream.phase', k),
        tiltRad: (draw(seed, 'birth.stream.tilt', k) - 0.5) * 1.3,
        widthShare: 0.032 + 0.026 * draw(seed, 'birth.stream.width', k),
        densityShare: (3e-6 + 4e-6 * draw(seed, 'birth.stream.dens', k)) * clamp(envelopeMassKg / initialEnvelopeKg * 4, 0.1, 1),
      }))
    : [];
  return {
    active,
    envelopeMassKg,
    envelopeRadiusAu,
    centrifugalRadiusAu,
    infallKgPerS,
    accretionLuminosityWatts,
    outburstFactor,
    cavityHalfAngleRad,
    streamers,
  };
}

// source: Frank et al. 2014 (arXiv:1402.3553), a tenth of what a star takes in leaves by its jet, at .85 of the speed that escapes the star; 4 in 100 of its work shine in lines
export const JET = { takes: 0.10, speed: 0.85, shines: 0.04 } as const;
const OUTER_KNOTS = 5, OUTER_CADENCE_YR = 55, AU_IN_YEAR = ( YEAR_S * 1000 ) / AU;
export function jetSpeedKmPerS(starKg: number, starRadiusM: number): number {
  return clamp(JET.speed * Math.sqrt(2 * G * starKg / Math.max(starRadiusM, 0.2 * SUN_M)) / 1000, 95, 850);
}
// source: OURS, as far as the oldest knot comes before the next takes its place, so that a flow keeps its length from knot to knot; what left before has mixed with the gas about the star. No flow is longer than its star's age lets it be
export const jetLengthAu = (speedKmPerS: number, ageMyr: number): number =>
  Math.max(300, speedKmPerS * AU_IN_YEAR * Math.min(1.08 * OUTER_KNOTS * OUTER_CADENCE_YR, 1e6 * ageMyr));

export function jetStateAt(
  seed: number,
  currentStarKg: number,
  starRadiusM: number,
  infall: InfallState,
  discGasKg: number,
  discLifetimeMyr: number,
  ysoClass: YsoClass,
  ageMyr: number,
  moment: Moment,
): ProtostellarJetState {
  // source: viscous accretion onto star M_dot_disc ~ M_gas / (2 * t_life) plus envelope infall
  const viscousAccretionKgPerS = ysoClass === 'class-III' || discGasKg <= 0
    ? 0
    : discGasKg / Math.max(2 * discLifetimeMyr * 1e6 * YEAR_S, YEAR_S);
  const totalAccretionKgPerS = (infall.infallKgPerS + viscousAccretionKgPerS) * infall.outburstFactor;
  // source: jets quench once accretion falls below ~1e-10 M_sun/yr (Frank et al. 2014, arXiv:1402.3553)
  const thresholdKgPerS = 1e-10 * SUN_KG / YEAR_S;
  if (totalAccretionKgPerS < thresholdKgPerS || ysoClass === 'class-III' || ysoClass === 'starless-core') {
    return {
      active: false,
      massFluxKgPerS: 0,
      launchSpeedKmPerS: 0,
      halfAngleRad: 0,
      lineLuminositySuns: 0,
      lengthAu: 0,
      emissionLines: 'none',
      knots: [],
    };
  }
  // source: Frank et al. 2014 (arXiv:1402.3553) & Tazaki et al. 2024 (arXiv:2412.07523), M_dot_jet ~ 0.1 M_dot_acc, v_jet ~ 1.2 v_esc
  const massFluxKgPerS = JET.takes * totalAccretionKgPerS;
  const launchSpeedKmPerS = jetSpeedKmPerS(currentStarKg, starRadiusM);
  const halfAngleRad = (ysoClass === 'class-0' ? 4.5 : 3.2) * DEG_RAD;
  const kineticWatts = 0.5 * massFluxKgPerS * det.whole(launchSpeedKmPerS * 1000, 2);
  const lineLuminositySuns = clamp((JET.shines * kineticWatts) / SUN_W, 1e-6, 0.5);
  const emissionLines = ysoClass === 'class-0' ? 'molecular-H2-CO-SiO' : 'atomic-Halpha-SII-OI';

  // source: Ray et al. 2023 (PMC10550818, HH 211) & Frank et al. 2014, ballistic knots every ~4 yr inner and ~60 yr outer with S-precession
  const knots: JetKnot[] = [];
  const precessionPeriodYr = 420 + 600 * draw(seed, 'birth.jet.prec');
  const wiggleAngle = 0.035 + 0.04 * draw(seed, 'birth.jet.wig');
  for (let i = 0; i < 10; i++) {
    const cadenceYr = i < 5 ? 4 : OUTER_CADENCE_YR;
    const slotSteps = BigInt(cadenceYr) * BigInt(YEAR_S) * SECOND;
    const win = window(moment, slotSteps);
    const back = i < 5 ? i : i - 4;
    const ageYears = (win.share + back) * cadenceYr;
    const born = win.number - BigInt(back);
    const serial = Number(born & 0xffffffn) * 2 + Number(i >= 5);
    const speed = launchSpeedKmPerS * (0.92 + 0.16 * draw(seed, 'birth.jet.v', serial));
    const distanceAu = speed * ageYears * AU_IN_YEAR;
    const precession = det.turn(Number(born) * cadenceYr / precessionPeriodYr + draw(seed, 'birth.jet.p0'));
    const radiusAu = 2.5 + distanceAu * det.tan(halfAngleRad);
    for (const lobe of [1, -1] as const) {
      const lateralX = lobe * distanceAu * wiggleAngle * precession.c;
      const lateralY = lobe * distanceAu * wiggleAngle * precession.s;
      knots.push({
        lobe,
        index: i,
        distanceAu: lobe * distanceAu,
        lateralOffsetAu: [lateralX, lateralY],
        radiusAu,
        speedKmPerS: speed,
        ageYears,
      });
    }
  }
  const lengthAu = jetLengthAu(launchSpeedKmPerS, ageMyr);
  return {
    active: true,
    massFluxKgPerS,
    launchSpeedKmPerS,
    halfAngleRad,
    lineLuminositySuns,
    lengthAu,
    emissionLines,
    knots,
  };
}
