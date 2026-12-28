import { byName, draw } from '../../core/random/chain';
import { phase, rate, type Moment } from '../time/clock';
import * as det from '../../core/math/det';
import { clamp, smooth } from '../systems/chance';
import type { Condensate } from '../systems/orbits/condensation';
import { AU, SUN_KG } from '../systems/record';
import { kepler3 } from '../../core/physics/orbits/period';
import { midplaneTemperatureK } from './grains';
import type {
  DiscBeltLevelBundle,
  EvolvedBelt,
  HostDiscState,
  RadialBand,
  ResolvedSectorPiece,
} from './types';

const TAU = 2 * Math.PI;
const BAND_COUNT = 16;
const SECTORS_PER_BAND = 12;
// source: Chiang & Goldreich 1997, ApJ 490, 368, a flared disc meets its star's light at an angle of some 0.05 rad; cited from memory.
const FLARE_RAD = 0.05;
const DUST_ALBEDO = 0.35;

function levelChoice(radiusPx: number): { readonly chosenLevel: 'glow' | 'bands' | 'pieces'; readonly fineBlendShare: number } {
  if (radiusPx < 4) {
    return { chosenLevel: 'glow', fineBlendShare: smooth(2.5, 4, radiusPx) };
  }
  if (radiusPx < 48) {
    return { chosenLevel: 'bands', fineBlendShare: smooth(36, 48, radiusPx) };
  }
  return { chosenLevel: 'pieces', fineBlendShare: 1 };
}

export function discLevelBundleAt(
  disc: HostDiscState,
  systemSeed: number,
  moment: Moment,
  radiusPx = 24,
): DiscBeltLevelBundle {
  const innerAu = Math.max(disc.innerEdgeAu, 0.04);
  const outerAu = Math.max(disc.gasOuterAu, innerAu * 1.5);
  const logRatio = det.log(outerAu / innerAu);
  const seed = byName(systemSeed, 'place', `disc-lod:${disc.hostId}`);

  const rawWeights: {
    innerAu: number;
    outerAu: number;
    midAu: number;
    dustWeight: number;
    gasWeight: number;
    tempK: number;
    species: Condensate;
    maxGrainMm: number;
  }[] = [];

  let sumDustW = 0;
  let sumGasW = 0;
  for (let i = 0; i < BAND_COUNT; i++) {
    const r0 = innerAu * det.exp((logRatio * i) / BAND_COUNT);
    const r1 = innerAu * det.exp((logRatio * (i + 1)) / BAND_COUNT);
    const mid = Math.sqrt(r0 * r1);
    const dr = r1 - r0;
    let gapDip = 1;
    for (const g of disc.gaps) {
      const x = (mid - g.radiusAu) / Math.max(0.5 * g.widthAu, 0.02);
      gapDip *= 1 - g.depthShare * det.exp(-0.5 * x * x);
    }
    const gasW = det.exp(-mid / Math.max(disc.scaleAu, 1)) * (dr / Math.max(disc.scaleAu, 1)) * gapDip;
    const dustScale = Math.max(0.45 * disc.scaleAu, 0.5);
    const dustW = det.exp(-mid / dustScale) * (dr / dustScale) * gapDip * gapDip;
    const tempK = midplaneTemperatureK(disc.iceLinesAu.water, mid, disc.fuvFluxG0);
    const species: Condensate = mid < disc.iceLinesAu.water
      ? (mid < disc.iceLinesAu.soot ? 'rock' : 'soot')
      : (mid < disc.iceLinesAu.co2 ? 'water' : mid < disc.iceLinesAu.co ? 'co2' : 'co');
    const maxGrainMm = mid >= disc.iceLinesAu.water
      ? disc.grainsAtSnowLine.maxGrainRadiusMm * det.pow(disc.iceLinesAu.water / mid, 0.4)
      : disc.grainsAt1Au.maxGrainRadiusMm;
    rawWeights.push({ innerAu: r0, outerAu: r1, midAu: mid, dustWeight: dustW, gasWeight: gasW, tempK, species, maxGrainMm });
    sumDustW += dustW;
    sumGasW += gasW;
  }

  const bands: RadialBand[] = [];
  const pieces: ResolvedSectorPiece[] = [];
  let totalScattered = 0;
  let totalThermal = 0;
  let starlightLeft = 1;
  const hostKg = Math.max(disc.hostMassKg, 0.08 * SUN_KG);

  for (let i = 0; i < rawWeights.length; i++) {
    const row = rawWeights[i]!;
    const dustMassKg = sumDustW > 0 ? disc.dustMassKg * (row.dustWeight / sumDustW) : 0;
    const gasMassKg = sumGasW > 0 ? disc.gasMassKg * (row.gasWeight / sumGasW) : 0;
    const areaM2 = Math.PI * (det.whole(row.outerAu * AU, 2) - det.whole(row.innerAu * AU, 2));
    const opticalDepth = areaM2 > 0 ? (dustMassKg * 0.25) / areaM2 : 0;
    const interceptShare = FLARE_RAD * (1 - det.exp(-opticalDepth / FLARE_RAD)) * ((row.outerAu - row.innerAu) / row.midAu);
    const interceptedWatts = disc.totalLuminosityWatts * starlightLeft * interceptShare;
    starlightLeft *= 1 - interceptShare;
    const scatteredWatts = DUST_ALBEDO * interceptedWatts;
    const thermalWatts = interceptedWatts - scatteredWatts;
    totalScattered += scatteredWatts;
    totalThermal += thermalWatts;

    bands.push({
      index: i,
      innerAu: row.innerAu,
      outerAu: row.outerAu,
      dustMassKg,
      gasMassKg,
      opticalDepth,
      temperatureK: row.tempK,
      scatteredWatts,
      thermalWatts,
      dominantSpecies: row.species,
      maxGrainMm: clamp(row.maxGrainMm, 1e-4, 50),
    });

    // source: Keplerian azimuthal rotation phi(t) = phi_0 + Omega(r) * t; sector weights normalized so sum(sector) === band to machine precision
    const periodS = kepler3(row.midAu * AU, hostKg);
    const turnNow = phase(moment, rate(periodS));
    const sectorRaw: number[] = [];
    let sectorSum = 0;
    for (let s = 0; s < SECTORS_PER_BAND; s++) {
      const lump = 1 + 0.28 * (draw(seed, 'disc.sec', i * SECTORS_PER_BAND + s) - 0.5);
      sectorRaw.push(lump);
      sectorSum += lump;
    }
    const arcRad = TAU / SECTORS_PER_BAND;
    for (let s = 0; s < SECTORS_PER_BAND; s++) {
      const share = sectorRaw[s]! / sectorSum;
      const azimuthRad = (TAU * turnNow + (s + 0.5) * arcRad) % TAU;
      pieces.push({
        bandIndex: i,
        sectorIndex: s,
        radiusAu: row.midAu,
        radialWidthAu: row.outerAu - row.innerAu,
        azimuthRad,
        arcRad,
        dustMassKg: dustMassKg * share,
        gasMassKg: gasMassKg * share,
        scatteredWatts: scatteredWatts * share,
        thermalWatts: thermalWatts * share,
        largestBodyRadiusM: clamp(row.maxGrainMm * 1e-3, 1e-7, 1e3),
      });
    }
  }

  const totalAreaM2 = Math.PI * (det.whole(outerAu * AU, 2) - det.whole(innerAu * AU, 2));
  const meanOpticalDepth = totalAreaM2 > 0 ? (disc.dustMassKg * 0.25) / totalAreaM2 : 0;
  const effectiveTemperatureK = totalThermal > 0
    ? bands.reduce((sum, b) => sum + b.temperatureK * b.thermalWatts, 0) / totalThermal
    : 0;
  const choice = levelChoice(radiusPx);

  return {
    id: `disc:${disc.hostId}`,
    kind: 'disc',
    hostId: disc.hostId,
    chosenLevel: choice.chosenLevel,
    fineBlendShare: choice.fineBlendShare,
    glow: {
      totalDustMassKg: disc.dustMassKg,
      totalGasMassKg: disc.gasMassKg,
      scatteredWatts: totalScattered,
      thermalWatts: totalThermal,
      effectiveTemperatureK,
      meanOpticalDepth,
      outerRadiusAu: outerAu,
    },
    bands,
    pieces,
  };
}

export function beltLevelBundleAt(
  eb: EvolvedBelt,
  hostMassKg: number,
  hostLuminosityWatts: number,
  systemSeed: number,
  moment: Moment,
  radiusPx = 24,
): DiscBeltLevelBundle {
  const innerAu = Math.max(eb.belt.inner / AU, 0.05);
  const outerAu = Math.max(eb.belt.outer / AU, innerAu * 1.05);
  const seed = byName(systemSeed, 'place', `belt-lod:${eb.belt.id}`);
  const beltBandsCount = 6;
  const rawW: number[] = [];
  let sumW = 0;
  for (let i = 0; i < beltBandsCount; i++) {
    const x = (i + 0.5) / beltBandsCount - 0.5;
    const w = det.exp(-6 * x * x);
    rawW.push(w);
    sumW += w;
  }

  const bands: RadialBand[] = [];
  const pieces: ResolvedSectorPiece[] = [];
  let totalScattered = 0;
  let totalThermal = 0;
  const icy = eb.belt.ice > 0.3;
  const albedo = icy ? 0.35 : 0.10;

  for (let i = 0; i < beltBandsCount; i++) {
    const r0 = innerAu + ((outerAu - innerAu) * i) / beltBandsCount;
    const r1 = innerAu + ((outerAu - innerAu) * (i + 1)) / beltBandsCount;
    const mid = 0.5 * (r0 + r1);
    const w = rawW[i]! / sumW;
    const bandMassKg = eb.currentMassKg * w;
    const areaM2 = Math.PI * (det.whole(r1 * AU, 2) - det.whole(r0 * AU, 2));
    const tau = eb.opticalDepth * (w * beltBandsCount);
    const intercepted = hostLuminosityWatts * (areaM2 / (4 * Math.PI * det.whole(mid * AU, 2))) * tau;
    const scatteredWatts = intercepted * albedo;
    const thermalWatts = intercepted * (1 - albedo);
    totalScattered += scatteredWatts;
    totalThermal += thermalWatts;

    bands.push({
      index: i,
      innerAu: r0,
      outerAu: r1,
      dustMassKg: bandMassKg,
      gasMassKg: 0,
      opticalDepth: tau,
      temperatureK: eb.temperatureK * Math.sqrt(((innerAu + outerAu) * 0.5) / mid),
      scatteredWatts,
      thermalWatts,
      dominantSpecies: icy ? 'water' : 'rock',
      maxGrainMm: 10,
    });

    const periodS = kepler3(mid * AU, Math.max(hostMassKg, 0.08 * SUN_KG));
    const turnNow = phase(moment, rate(periodS));
    const secW: number[] = [];
    let secSum = 0;
    for (let s = 0; s < SECTORS_PER_BAND; s++) {
      const lw = 1 + 0.35 * (draw(seed, 'belt.sec', i * SECTORS_PER_BAND + s) - 0.5);
      secW.push(lw);
      secSum += lw;
    }
    const arcRad = TAU / SECTORS_PER_BAND;
    for (let s = 0; s < SECTORS_PER_BAND; s++) {
      const share = secW[s]! / secSum;
      pieces.push({
        bandIndex: i,
        sectorIndex: s,
        radiusAu: mid,
        radialWidthAu: r1 - r0,
        azimuthRad: (TAU * turnNow + (s + 0.5) * arcRad) % TAU,
        arcRad,
        dustMassKg: bandMassKg * share,
        gasMassKg: 0,
        scatteredWatts: scatteredWatts * share,
        thermalWatts: thermalWatts * share,
        largestBodyRadiusM: det.cbrt((3 * bandMassKg * share * 0.08) / (4 * Math.PI * (icy ? 1400 : 2300))),
      });
    }
  }

  const choice = levelChoice(radiusPx);
  return {
    id: `belt:${eb.belt.id}`,
    kind: 'belt',
    hostId: eb.belt.about,
    chosenLevel: choice.chosenLevel,
    fineBlendShare: choice.fineBlendShare,
    glow: {
      totalDustMassKg: eb.currentMassKg,
      totalGasMassKg: 0,
      scatteredWatts: totalScattered,
      thermalWatts: totalThermal,
      effectiveTemperatureK: eb.temperatureK,
      meanOpticalDepth: eb.opticalDepth,
      outerRadiusAu: outerAu,
    },
    bands,
    pieces,
  };
}
