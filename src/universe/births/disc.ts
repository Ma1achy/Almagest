import { luminositySunsFromRT, radiusSunsFromLT } from '../../core/physics/light/stellar';
import { stellarDates } from '../ages/stellar-track';
import { parsecM, solarLuminosityW } from '../../core/physics/constants';
import { byName, draw } from '../../core/random/chain';
import type { Moment } from '../time/clock';
import * as det from '../../core/math/det';
import type { Inventory } from '../elements';
import { birthDisc } from '../systems/orbits/birth-disc';
import { dwarf } from '../systems/bodies';
import { clamp, smooth, ten } from '../systems/chance';
import type { FieldDisc } from '../systems/discs/field';
import { AU, SUN_KG, SUN_M, type Spec, type Vector3 } from '../systems/record';
import { grainProfileAt, heightAt, iceLinesAt, midplaneTemperatureK } from './grains';
import { infallStateAt, jetStateAt, ysoClassAt } from './infall';
import type {
  BirthEnvironment,
  BoiledDiscState,
  DiscGap,
  GrowingWorld,
  HostDiscState,
  NearbyHotStar,
  NoDiscReason,
} from './types';

const SUN_W = solarLuminosityW;
const ALPHA_GAP = 1e-3;
// source: kinds/cosmos/birth-disc/belts/boiled.ts, H-alpha recombination brightness calibration 1.66e15 nMgy/sr
const RIM_NMGY = 1.66e15;

export function clusterFuvFluxG0(spec: Spec, env?: BirthEnvironment): {
  readonly fuvFluxG0: number;
  readonly hotStar: NearbyHotStar | null;
} {
  if (env?.hotStar) {
    const dPc = Math.max(env.hotStar.distancePc, 0.01);
    // source: Habing 1968 / Fatuzzo & Adams 2008 (arXiv:0712.3487), FUV flux in Habing G0 units (1.6e-6 W/m2) from OB star at d_pc
    const fuvFromStar = (0.35 * env.hotStar.luminositySuns * SUN_W) / (4 * Math.PI * det.whole(dPc * parsecM, 2) * 1.6e-6);
    return { fuvFluxG0: Math.max(env.fuvFluxG0 ?? 1, fuvFromStar), hotStar: env.hotStar };
  }
  const seed = byName(spec.seed, 'system', 'birth.env');
  // source: Winter & Haworth 2022 (arXiv:2206.11910), F_FUV ≈ 1400 G0 * (rho_* / 1000 M_sun pc^-3)^0.5
  const crowdNumber = spec.crowd ?? 8;
  const starDensityPerPc3 = 0.001 * ten(crowdNumber / 4);
  const rhoSunsPc3 = 0.55 * starDensityPerPc3;
  const baseG0 = env?.fuvFluxG0 ?? Math.max(1, 1400 * Math.sqrt(rhoSunsPc3 / 1000));
  if (baseG0 < 900 && crowdNumber < 20) return { fuvFluxG0: baseG0, hotStar: null };
  const distancePc = clamp(0.06 + 0.34 * draw(seed, 'env.hot.d'), 0.04, 0.5);
  const massSuns = 18 + 28 * draw(seed, 'env.hot.m');
  const d = dwarf(massSuns);
  const lumSuns = luminositySunsFromRT(d.radius, d.temperature);
  // source: Sternberg, Hoffmann & Pauldrach 2003, O-star Lyman continuum Q0 ~ 1e48.5 to 1e49.5 s^-1
  const ionizingPhotonsPerS = 2.5e48 * det.pow(massSuns / 20, 2.4);
  const polar = det.turn(det.acos(1 - 2 * draw(seed, 'env.hot.z')) / (2 * Math.PI));
  const azimuth = det.turn(draw(seed, 'env.hot.phi'));
  const direction: Vector3 = [polar.s * azimuth.c, polar.s * azimuth.s, polar.c];
  const fuvFromStar = (0.35 * lumSuns * SUN_W) / (4 * Math.PI * det.whole(distancePc * parsecM, 2) * 1.6e-6);
  return {
    fuvFluxG0: Math.max(baseG0, fuvFromStar),
    hotStar: { massSuns, luminositySuns: lumSuns, ionizingPhotonsPerS, distancePc, direction },
  };
}

export function hostDiscLifetimesMyr(
  hostSeed: number,
  targetMassSuns: number,
  widestStableOrbitAu: number,
  isSecondaryHost: boolean,
  fuvFluxG0: number,
): {
  readonly unboiledLifetimeMyr: number;
  readonly lifetimeMyr: number;
  readonly companionPrevented: boolean;
  readonly companionCutAu: number | null;
} {
  // source: Moe & Kratter 2021 & Andrews 2020 (arXiv:2001.05007), close companions <1.5 AU strip circumstellar discs; <60 AU truncate to ~0.35 a_bin and halve tau
  if (widestStableOrbitAu < 0.8) {
    return { unboiledLifetimeMyr: 0, lifetimeMyr: 0, companionPrevented: true, companionCutAu: widestStableOrbitAu };
  }
  if (isSecondaryHost && widestStableOrbitAu < 1e6) {
    const keepShare = clamp(0.15 + 0.85 * (det.log(Math.max(widestStableOrbitAu / 3, 0.1)) / (1.3 * 2.302585092994046)), 0.1, 1);
    if (draw(hostSeed, 'birth.companion.keep') > keepShare && widestStableOrbitAu < 15) {
      return { unboiledLifetimeMyr: 0, lifetimeMyr: 0, companionPrevented: true, companionCutAu: widestStableOrbitAu };
    }
  }
  const companionCutAu = widestStableOrbitAu < 120 ? Math.max(0.5, 0.78 * widestStableOrbitAu) : null;
  // source: Pfalzner, Dehghani & Michel 2022 (arXiv:2210.02420) & Richings/Mamajek 2009: low-mass tau ~6.2 Myr, Sun-like ~3.2 Myr, >2 M_sun ~1.8 Myr
  const massTauMyr = targetMassSuns < 0.6
    ? 6.2
    : targetMassSuns > 1.9
      ? 1.8
      : 6.2 - 3.0 * smooth(0.6, 1.3, targetMassSuns) - 1.4 * smooth(1.3, 2.2, targetMassSuns);
  const binaryFactor = companionCutAu !== null && companionCutAu < 45 ? 0.52 : 1.0;
  const u = clamp(draw(hostSeed, 'birth.disc.life'), 0.015, 0.992);
  // source: exponential survival fraction f(t) = exp(-t / tau) => t_d = -tau ln(u)
  const unboiledLifetimeMyr = -massTauMyr * binaryFactor * det.log(u);
  // source: Winter & Haworth 2022 (arXiv:2206.11910), external FUV shortens disc life to ~1 Myr in rich OB clusters (G0 > 1000)
  const fuvFactor = 1 / (1 + det.pow(Math.max(0, fuvFluxG0 - 150) / 2600, 0.65));
  const lifetimeMyr = unboiledLifetimeMyr * fuvFactor;
  return { unboiledLifetimeMyr, lifetimeMyr, companionPrevented: false, companionCutAu };
}

export function starTrackAtAge(targetMassSuns: number, ageMyr: number, metalsDex = 0): {
  readonly currentMassSuns: number;
  readonly radiusSuns: number;
  readonly temperatureK: number;
  readonly intrinsicLuminositySuns: number;
} {
  const ms = dwarf(Math.max(0.08, targetMassSuns));
  const msLum = luminositySunsFromRT(ms.radius, ms.temperature);
  if (ageMyr < 0) {
    return { currentMassSuns: 0, radiusSuns: 0, temperatureK: 20, intrinsicLuminositySuns: 0 };
  }
  // source: Fischer et al. 2017, protostellar mass growth M_*(t) = M_f * (1 - 0.95 * 2^(-t / 0.11 Myr))
  const currentMassSuns = targetMassSuns * (1 - 0.95 * det.pow(0.5, ageMyr / 0.11));
  // source: Hayashi pre-main-sequence contraction track L_pms ~ L_1Myr * (t / 1 Myr)^(-2/3) before settling onto ZAMS
  const zamsMyr = stellarDates(targetMassSuns, metalsDex).mainSequenceGyr * 1000;
  if (ageMyr >= zamsMyr) {
    return { currentMassSuns: targetMassSuns, radiusSuns: ms.radius, temperatureK: ms.temperature, intrinsicLuminositySuns: msLum };
  }
  const lum1Myr = 1.9 * det.pow(Math.max(targetMassSuns, 0.1), 1.45);
  const hayashiLum = lum1Myr * det.pow(clamp(ageMyr, 0.04, zamsMyr), -2 / 3);
  const blend = smooth(0.25 * zamsMyr, zamsMyr, ageMyr);
  const intrinsicLuminositySuns = hayashiLum * (1 - blend) + msLum * blend;
  const hayashiTemp = clamp(3950 * det.pow(Math.max(targetMassSuns, 0.1), 0.14), 2900, ms.temperature);
  const temperatureK = hayashiTemp * (1 - blend) + ms.temperature * blend;
  const radiusSuns = radiusSunsFromLT(intrinsicLuminositySuns, temperatureK);
  return { currentMassSuns, radiusSuns, temperatureK, intrinsicLuminositySuns };
}

export function planetGapsAt(
  hostMassKg: number,
  waterLineAu: number,
  embryos: readonly GrowingWorld[],
): readonly DiscGap[] {
  const gaps: DiscGap[] = [];
  for (const w of embryos) {
    const q = w.currentMassKg / Math.max(hostMassKg, 0.08 * SUN_KG);
    if (q < 3e-6) continue;
    const tempK = midplaneTemperatureK(waterLineAu, Math.max(w.currentAu, 0.02));
    const aspectHOverR = clamp(heightAt(hostMassKg, tempK, w.currentAu * AU).aspect, 0.02, 0.18);
    // source: Kanagawa et al. 2015, MNRAS 448, 994 & 2016, PASJ 68, 43: K = q^2 (H/r)^-5 alpha^-1, Sigma_min/Sigma_0 = 1 / (1 + 0.04 K)
    const kParam = (q * q) * det.whole(aspectHOverR, -5) / ALPHA_GAP;
    const depthShare = 1 - 1 / (1 + 0.04 * kParam);
    if (depthShare < 0.03) continue;
    // source: arXiv:1603.03853 eq. 4 (Kanagawa et al. 2016)
    const widthAu = Math.max(
      aspectHOverR * w.currentAu,
      0.41 * Math.sqrt(q) * det.pow(aspectHOverR, -0.75) * det.pow(ALPHA_GAP, -0.25) * w.currentAu,
    );
    const pebbleExtraDepthShare = clamp(depthShare * 1.25, depthShare, 0.995) - depthShare;
    const pebbleTrapBoost = 1 + 1.8 * depthShare;
    gaps.push({
      planetId: w.bodyId,
      planetMassKg: w.currentMassKg,
      radiusAu: w.currentAu,
      widthAu,
      depthShare,
      pebbleExtraDepthShare,
      pebbleTrapBoost,
    });
  }
  return gaps;
}

function boiledStateAt(
  hostSeed: number,
  alive: boolean,
  gasOuterAu: number,
  fuvFluxG0: number,
  hotStar: NearbyHotStar | null,
  starLumSuns: number,
): BoiledDiscState | null {
  if (!alive || !hotStar || (fuvFluxG0 < 600 && hotStar.distancePc > 0.45)) return null;
  // source: Winter & Haworth 2022 (arXiv:2206.11910) & Henney & O'Dell 1999 (ApJ 527, 711): R_IF = 1200 AU (Mdot/1e-8)^(2/3) (d/pc)^(2/3) (Phi/1e45)^(-1/3)
  const windMsunPerYr = clamp(1.2e-8 * det.pow(fuvFluxG0 / 1000, 0.75) * (gasOuterAu / 100), 1e-9, 2e-6);
  const frontRadiusAu = clamp(
    1200 * det.pow(windMsunPerYr / 1e-8, 2 / 3) * det.pow(hotStar.distancePc, 2 / 3) * det.pow(hotStar.ionizingPhotonsPerS / 1e45, -1 / 3),
    35,
    800,
  );
  const discCutRadiusAu = Math.min(gasOuterAu, 0.42 * frontRadiusAu);
  const tailLengthAu = frontRadiusAu * (5.5 + 2.5 * draw(hostSeed, 'boil.tail'));
  const awayFromHotStar: Vector3 = [-hotStar.direction[0], -hotStar.direction[1], -hotStar.direction[2]];
  const rimScale = clamp((hotStar.ionizingPhotonsPerS / 1e49) * det.whole(0.047 / Math.max(hotStar.distancePc, 0.02), 2), 0.15, 6);
  const rimBrightnessNmgySr = rimScale * RIM_NMGY;
  // source: kinds/cosmos/birth-disc/belts/boiled.ts 16-element BOILED row layout
  const boiledRow: readonly number[] = [
    0, 0, 0,
    frontRadiusAu, tailLengthAu, discCutRadiusAu,
    0, 0, 1,
    hotStar.direction[0], hotStar.direction[1], hotStar.direction[2],
    rimScale, starLumSuns * 1200, 0.65, 5 + (hostSeed % 24),
  ];
  return {
    frontRadiusAu,
    tailLengthAu,
    discCutRadiusAu,
    massLossMsunPerYr: windMsunPerYr,
    fuvFluxG0,
    ionizingPhotonsPerS: hotStar.ionizingPhotonsPerS,
    awayFromHotStar,
    rimBrightnessNmgySr,
    boiledRow,
  };
}

function buildFieldAndYoungParams(
  hostSeed: number,
  hostKg: number,
  fuvFluxG0: number,
  lumSuns: number,
  teffK: number,
  scaleAu: number,
  mmRadiusAu: number,
  gasOuterAu: number,
  innerEdgeAu: number,
  smallGrainKg: number,
  largeGrainKg: number,
  iceLines: Readonly<Record<string, number>>,
  companionCutAu: number | null,
  infall: ReturnType<typeof infallStateAt>,
  gaps: readonly DiscGap[],
): { readonly fieldDisc: FieldDisc; readonly youngDiscParams: Readonly<Record<string, number>> } {
  const areaCm2 = 2 * Math.PI * det.whole(scaleAu * 1.495978707e13, 2);
  const sigS = smallGrainKg * 1000 / Math.max(areaCm2, 1);
  const sigL = largeGrainKg * 1000 / Math.max(areaCm2 * 0.4, 1);
  const aspectAu = (rAu: number) => heightAt(hostKg, midplaneTemperatureK(iceLines.water ?? 2.7, rAu, fuvFluxG0), rAu * AU).aspect;
  const h100 = clamp(100 * aspectAu(100), 3.2, 20), flare = clamp(det.log(aspectAu(100) / aspectAu(20)) / det.log(5), 0, 0.5);
  const cavRadius = innerEdgeAu > 0.8 ? innerEdgeAu : 0;
  const rhoEnv = infall.active
    ? infall.envelopeMassKg * 1000 / ((4 / 3) * Math.PI * det.whole(Math.max(infall.envelopeRadiusAu, 100) * 1.495978707e13, 3))
    : 0;
  const reachAu = infall.active ? Math.max(infall.envelopeRadiusAu * 2.2, 2500) : Math.max(gasOuterAu * 3, 600);
  // source: src/kinds/cosmos/birth-disc/belts/field.gpu.ts 24-slot FieldDisc.p order
  const p: readonly number[] = [
    sigS, sigL, scaleAu, 1.0, Math.max(0.05, Math.min(innerEdgeAu, 0.5)),
    cavRadius, 0.002, h100, 1 + flare, 0.08,
    mmRadiusAu, 0, 0, 0, 0.15,
    infall.envelopeRadiusAu, rhoEnv, infall.centrifugalRadiusAu, det.sin(infall.cavityHalfAngleRad) * 0.08, 0.25,
    reachAu, hostSeed % 65535, 0, 9.0,
  ];
  const fieldGaps = gaps.slice(0, 12).map(g => [
    g.radiusAu, 0.5 * g.widthAu, 1 - g.depthShare, 1 - (g.depthShare + g.pebbleExtraDepthShare),
  ] as const);
  // source: src/makers/cosmos/discs/planet-forming-disc.ts NAMES parameter keys
  const youngDiscParams: Record<string, number> = {
    sig_s: clamp(sigS, 1e-6, 0.05),
    sig_m: clamp(sigL, 1e-6, 0.12),
    rs: scaleAu,
    gam: 1.0,
    // source: Lynden-Bell & Pringle 1974, the same exp(-r / scale) that ./grains.ts and ./levels.ts lay the disc by; its thin end is the air round it
    rd: scaleAu,
    taper: 1,
    halo: 0,
    rin: innerEdgeAu,
    h100,
    flare,
    rmap: scaleAu,
    // source: arXiv:1812.04041 (Huang et al. 2018), the rings of eighteen discs do not stand at their snow lines; the deepest gaps of its planets stand here, whose dust goes as the square of this dip
    ...Object.assign({ snowd: Number(gaps.length > 0), snow1: 0, snow2: 0, snow3: 0 }, ...[...gaps].sort((a, b) => b.depthShare - a.depthShare).slice(0, 3).map((gap, i) =>
      ({ [`snow${i + 1}`]: gap.radiusAu, [`gapw${i + 1}`]: 0.5 * gap.widthAu / gap.radiusAu, [`gapd${i + 1}`]: 1 - Math.sqrt(1 - gap.depthShare) }))),
    env: infall.active ? clamp(rhoEnv * 1e9, 1e-11, 5e-8) : 0,
    cavw: clamp(infall.cavityHalfAngleRad / 0.8, 0.5, 1.4),
    fallr: infall.centrifugalRadiusAu,
    seed: (hostSeed % 65535) + 1,
    ...(companionCutAu !== null ? { cutr: companionCutAu, cutw: 0.10 } : {}),
  };
  return {
    fieldDisc: { p, gaps: fieldGaps, lum: lumSuns, teff: teffK },
    youngDiscParams,
  };
}

export interface EvaluateHostDiscInput {
  readonly hostId: string;
  readonly hostSeed: number;
  readonly targetHostMassKg: number;
  readonly hasSupernovaRemnant: boolean;
  readonly widestStableOrbitAu: number;
  readonly isSecondaryHost: boolean;
  readonly ageMyr: number;
  readonly metalsDex: number;
  readonly elements: Inventory;
  readonly fuvFluxG0: number;
  readonly hotStar: NearbyHotStar | null;
  readonly embryos: readonly GrowingWorld[];
  readonly boundSolidsAlreadyInWorldsKg: number;
  readonly boundGasAlreadyInWorldsKg: number;
  readonly moment: Moment;
}

export function evaluateHostDiscAt(input: EvaluateHostDiscInput): HostDiscState {
  const targetMassSuns = input.targetHostMassKg / SUN_KG;
  const life = hostDiscLifetimesMyr(
    input.hostSeed,
    targetMassSuns,
    input.widestStableOrbitAu,
    input.isSecondaryHost,
    input.fuvFluxG0,
  );
  const track = starTrackAtAge(targetMassSuns, input.ageMyr, input.metalsDex);
  const currentHostKg = Math.max(track.currentMassSuns * SUN_KG, 0.02 * SUN_KG);
  const starRadiusM = Math.max(track.radiusSuns * SUN_M, 0.15 * SUN_M);

  let alive = false;
  let noDiscReason: NoDiscReason | null = null;
  if (input.ageMyr < 0) {
    noDiscReason = 'not-born-yet';
  } else if (input.hasSupernovaRemnant) {
    noDiscReason = 'remnant-stripped';
  } else if (life.companionPrevented) {
    noDiscReason = 'close-companion';
  } else if (input.ageMyr >= life.lifetimeMyr) {
    noDiscReason = input.ageMyr < life.unboiledLifetimeMyr
      ? 'photoevaporated'
      : input.ageMyr < 5
        ? 'early-dispersal'
        : 'dispersed';
  } else {
    alive = true;
  }

  const ysoClass = alive
    ? ysoClassAt(input.ageMyr, life.lifetimeMyr)
    : input.ageMyr < 0
      ? 'starless-core'
      : 'class-III';

  const birth = birthDisc(Math.min(targetMassSuns, 8), Math.max(input.ageMyr, 0.1) / 1000, input.elements);
  const scaleAu = life.companionCutAu !== null ? Math.min(birth.scaleAu, 0.55 * life.companionCutAu) : birth.scaleAu;

  const infall = infallStateAt(
    input.hostSeed,
    input.targetHostMassKg,
    input.ageMyr < 0 ? 0 : currentHostKg,
    starRadiusM,
    input.ageMyr,
    scaleAu,
    ysoClass,
    input.moment,
  );

  const stellarLuminosityWatts = track.intrinsicLuminositySuns * SUN_W;
  const totalLuminosityWatts = stellarLuminosityWatts + infall.accretionLuminosityWatts;
  const totalLumSuns = totalLuminosityWatts / SUN_W;

  // source: Andrews et al. 2018 (arXiv:1808.10510), dust about a hundredth of the gas and going with the metals; cited from memory.
  const zFactor = ten(clamp(input.metalsDex, -1.5, 0.5));
  const initialDiscDustKg = Math.min(0.04 * birth.massKg, birth.massKg * 0.015 * zFactor + input.boundSolidsAlreadyInWorldsKg);
  const clearing = alive && life.lifetimeMyr > 0 ? 1 - smooth(0.90, 1.0, clamp(input.ageMyr / life.lifetimeMyr, 0, 1)) : 0;
  const gasMassKg = Math.max(0, birth.massKg * clearing - input.boundGasAlreadyInWorldsKg);
  const dustMassKg = alive ? Math.max(1e20, (initialDiscDustKg - input.boundSolidsAlreadyInWorldsKg) * clearing) : 0;

  // source: Andrews et al. 2018 & Andrews 2020 (arXiv:2001.05007), CO gas outer radius ~2.5x mm dust radius
  const baseMmAu = 58 * det.pow(Math.max(targetMassSuns, 0.1), 0.74);
  const gasOuterBase = Math.max(2.2 * scaleAu, 2.4 * baseMmAu);
  const boiled = boiledStateAt(
    input.hostSeed,
    alive,
    life.companionCutAu !== null ? Math.min(gasOuterBase, life.companionCutAu) : gasOuterBase,
    input.fuvFluxG0,
    input.hotStar,
    Math.max(totalLumSuns, 0.05),
  );
  const outerLimitAu = boiled
    ? boiled.discCutRadiusAu
    : life.companionCutAu !== null
      ? Math.min(gasOuterBase, life.companionCutAu)
      : gasOuterBase;
  const gasOuterAu = Math.max(1.5, outerLimitAu);
  const mmRadiusAu = Math.min(baseMmAu, 0.48 * gasOuterAu);

  // source: dust sublimation inner rim at ~1400 K, plus Owen et al. 2013 photoevaporative hole up to ~25 AU in transition discs
  const sublimationAu = Math.max(0.03, det.whole(150 / 1400, 2) * Math.sqrt(Math.max(totalLumSuns, 1e-3)));
  const transitionHoleAu = ysoClass === 'transition' && life.lifetimeMyr > 0
    ? 28 * smooth(0.90, 0.995, input.ageMyr / life.lifetimeMyr) * Math.sqrt(Math.max(targetMassSuns, 0.2))
    : 0;
  const innerEdgeAu = Math.min(0.6 * gasOuterAu, Math.max(sublimationAu, transitionHoleAu));

  // source: a warmed disc goes as the fourth root of the light, so a burst of infall moves every line out as its square root.
  const burst = Math.sqrt(totalLuminosityWatts / Math.max(totalLuminosityWatts - infall.accretionLuminosityWatts, 1));
  const waterLineAu = birth.waterLineAu * (infall.accretionLuminosityWatts > 0 ? burst : 1);
  const iceLinesAu = iceLinesAt(waterLineAu);
  const gaps = alive ? planetGapsAt(currentHostKg, waterLineAu, input.embryos) : [];
  const gapDepthAtRadius = (rAu: number) => {
    let gasFactor = 1;
    let dustFactor = 1;
    let trapBoost = 1;
    for (const g of gaps) {
      const x = (rAu - g.radiusAu) / Math.max(0.5 * g.widthAu, 0.02);
      const dip = det.exp(-0.5 * x * x);
      gasFactor *= 1 - g.depthShare * dip;
      dustFactor *= 1 - (g.depthShare + g.pebbleExtraDepthShare) * dip;
      const bumpX = (rAu - (g.radiusAu + 0.85 * g.widthAu)) / Math.max(0.35 * g.widthAu, 0.02);
      trapBoost = Math.max(trapBoost, 1 + (g.pebbleTrapBoost - 1) * det.exp(-0.5 * bumpX * bumpX));
    }
    return { gasFactor, dustFactor, trapBoost };
  };

  const grainCtx = {
    hostKg: currentHostKg,
    waterLineAu,
    gasMassKg,
    dustMassKg,
    scaleAu,
    innerEdgeAu,
    outerCutAu: gasOuterAu,
    elements: input.elements,
    fuvFluxG0: input.fuvFluxG0,
    gapDepthAtRadius,
  };
  const grainsAt1Au = grainProfileAt(grainCtx, Math.max(0.55 * iceLinesAu.water, innerEdgeAu * 1.05));
  const grainsAtSnowLine = grainProfileAt(grainCtx, Math.max(1.08 * iceLinesAu.water, innerEdgeAu * 1.25));
  const pebbleFraction = alive ? clamp(0.5 * (grainsAt1Au.pebbleShare + grainsAtSnowLine.pebbleShare), 0.15, 0.92) : 0;
  const largeGrainMassKg = dustMassKg * pebbleFraction;
  const smallGrainMassKg = dustMassKg - largeGrainMassKg;

  const jet = jetStateAt(
    input.hostSeed,
    currentHostKg,
    starRadiusM,
    infall,
    gasMassKg,
    Math.max(life.lifetimeMyr, 0.1),
    ysoClass,
    input.ageMyr,
    input.moment,
  );

  const { fieldDisc, youngDiscParams } = buildFieldAndYoungParams(
    input.hostSeed,
    currentHostKg,
    input.fuvFluxG0,
    Math.max(totalLumSuns, 0.01),
    Math.max(track.temperatureK, 2500),
    scaleAu,
    mmRadiusAu,
    gasOuterAu,
    innerEdgeAu,
    smallGrainMassKg,
    largeGrainMassKg,
    iceLinesAu,
    boiled ? boiled.discCutRadiusAu : life.companionCutAu,
    infall,
    gaps,
  );

  return {
    hostId: input.hostId,
    hostMassKg: input.ageMyr < 0 ? 0 : currentHostKg,
    targetHostMassKg: input.targetHostMassKg,
    stellarLuminosityWatts,
    totalLuminosityWatts,
    effectiveTemperatureK: track.temperatureK,
    ageMyr: input.ageMyr,
    lifetimeMyr: life.lifetimeMyr,
    unboiledLifetimeMyr: life.unboiledLifetimeMyr,
    alive,
    hasDisc: alive,
    noDiscReason,
    ysoClass,
    gasMassKg,
    dustMassKg,
    smallGrainMassKg,
    largeGrainMassKg,
    scaleAu,
    mmRadiusAu,
    gasOuterAu,
    innerEdgeAu,
    companionCutAu: life.companionCutAu,
    fuvFluxG0: input.fuvFluxG0,
    iceLinesAu,
    grainsAt1Au,
    grainsAtSnowLine,
    gaps,
    infall,
    jet,
    boiled,
    fieldDisc,
    youngDiscParams,
  };
}
