import { VT_STORED } from '../../../../universe/web/lattice';
import { scale } from '../../../../core/math/vec';
import { failed, succeeded, unhandled } from '../../../../core/result';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import type { WaterReading } from '../../../../makers/land/waters/face';
import { bornIn, inParticleFrame, type BirthSite } from '../../../../makers/shared/particles/birth';
import { fallingRateMmH, precipitationShare } from '../shower';
import { PARTICLE_DESIGNS } from '../../../../makers/shared/particles/designs';
import { meanParticleMassKg, splashSourceOf } from '../../../../makers/shared/particles/settled';
import type { ParticleDesign, ParticleSourceRecord } from '../../../../makers/shared/particles/types';
import type { ParticleAir } from './air';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';

type AirAt = (heightM: number) => Answer<ParticleAir>;

function falling(site: BirthSite, air: WeatherSample, design: ParticleDesign, heightM: number, reachM: number, airAt: AirAt): Answer<ParticleSourceRecord[]> {
  const { precipitation: rain } = air.sky;
  const { kind, cloudBaseM, groundRateMmH } = rain;
  const sources: ParticleSourceRecord[] = [];
  const { emission, body } = design.parts;
  const layerM = body.terminalSpeedMps * emission.maxLifeS;
  if (2 * reachM / layerM > VT_STORED ** 3) return failed({ kind: 'outside-law', law: 'falling particles', says: 'Ask for a shorter column of precipitation.' });
  const first = Math.max(0, Math.floor((heightM - reachM) / layerM));
  const last = Math.min(cloudBaseM, heightM + reachM + layerM * (1 + emission.lifeJitter));
  const { direction, radiusM } = site.anchor;
  const place = { seed: site.seed, surfaceM: scale(direction, radiusM - (site.figureRiseM ?? 0)), cellM: site.widthM };
  const cover = precipitationShare(air.sky, place);
  if (cover <= 0 || first * layerM >= last) return succeeded(sources);
  switch (kind) {
    case 'none': return rain.virga ? failed({ kind: 'part-not-in-yet', what: 'precipitation phase above evaporating rain' }) : succeeded(sources);
    case 'hail':
    case 'sleet': return failed({ kind: 'part-not-in-yet', what: kind + ' particle design' });
    case 'snow':
    case 'drizzle':
    case 'freezing-rain':
    case 'rain': break;
    default: return unhandled(kind);
  }
  if ((kind === 'snow') !== (design.causes.birth === 'flakes')) return succeeded(sources);
  for (let layer = first; layer * layerM < last; layer++) {
    const lowM = layer * layerM, depthM = Math.min(layerM, cloudBaseM - lowM);
    const rateMmH = fallingRateMmH(rain, lowM + depthM / 2);
    if (!(rateMmH > 0)) continue;
    const local = airAt(lowM + depthM / 2);
    if (!local.ok) return local;
    const { wind, fluidDensityKgM3 } = local.value;
    const made = bornIn({ ...site, wind, fluidDensityKgM3 }, design, lowM, depthM, rateMmH * cover, 1);
    if (!made) continue;
    sources.push(made);
    if (layer === 0 && groundRateMmH > 0) {
      const hit = splashSourceOf({ ...made, peakRatePerS: made.peakRatePerS * groundRateMmH * layerM / (rateMmH * depthM) });
      if (hit) sources.push(hit);
    }
  }
  return succeeded(sources);
}

function waveSource(site: BirthSite, water: WaterReading, design: ParticleDesign) {
  const { sprayMassFluxKgM2S, bubblePlumeShare, dropletMedianRadiusUm } = water.particles;
  const bubble = design.parts.termination.underwater;
  const share = (1 - water.iceCoverShare) * (bubble ? bubblePlumeShare : 1);
  if (!(share > 0) || !water.surfacePresent || water.liquid === 'lava' || (!bubble && !(sprayMassFluxKgM2S > 0))) return;
  const fluidDensityKgM3 = water.column.densityKgM3;
  const wind = { referenceWindMps: inParticleFrame(site.anchor.direction, water.flowVectorBodyMS), gustAmplitudeMps: 0, roughnessLengthM: 0 };
  const made = bornIn(bubble ? { ...site, wind, fluidDensityKgM3 } : site, design, 0, site.widthM, 0, share);
  if (!made) return;
  const { body, emission } = made.parts;
  const [leastM, mostM] = body.diameterRangeM;
  const factor = !bubble && dropletMedianRadiusUm > 0 ? 4e-6 * dropletMedianRadiusUm / (leastM + mostM) : 1;
  const particleDensityKgM3 = bubble ? site.fluidDensityKgM3 : fluidDensityKgM3;
  const radiusM = site.widthM / Math.sqrt(Math.PI);
  const source: ParticleSourceRecord = { ...made, parts: { ...made.parts,
    body: { ...body, particleDensityKgM3, diameterRangeM: [leastM * factor, mostM * factor] },
    emission: { ...emission, halfExtentM: [radiusM, radiusM, emission.halfExtentM[2]] },
  } };
  const rateM2S = bubble ? emission.ratePerM2PerS : sprayMassFluxKgM2S / meanParticleMassKg(source);
  return { ...source, peakRatePerS: site.widthM ** 2 * rateM2S };
}

export function fallsAt(site: BirthSite, air: WeatherSample, water: WaterReading, nearVent: boolean,
  heightM: number, reachM: number, airAt: AirAt, gaps: AnswerFault[]): Answer<ParticleSourceRecord[]> {
  const sources: ParticleSourceRecord[] = [];
  for (const design of Object.values(PARTICLE_DESIGNS)) {
    const { birth, minLavaTemperatureK, minWindFrictionMps } = design.causes;
    if (!birth || birth === 'outgassing') continue;
    if (birth === 'drops' || birth === 'flakes') {
      const fall = falling(site, air, design, heightM, reachM, airAt);
      if (!fall.ok) {
        const fault = fall.error;
        if (fault.kind !== 'part-not-in-yet') return fall;
        if (!gaps.some(g => g.kind === fault.kind && g.what === fault.what)) gaps.push(fault);
        continue;
      }
      sources.push(...fall.value);
      continue;
    }
    const { emission } = design.parts;
    const farM = emission.halfExtentM[2] * 2 + (Math.abs(emission.initialVelocityMps[2]) + emission.velocitySpreadMps) * emission.maxLifeS * (1 + emission.lifeJitter);
    if (Math.abs(heightM) > reachM + farM) continue;
    if (birth === 'spume' || birth === 'foam') {
      const wave = waveSource(site, water, design);
      if (wave) sources.push(wave);
      continue;
    }
    let share: number;
    switch (birth) {
      case 'whirl': share = water.surfacePresent ? 0 : air.sky.dust.devils; break;
      case 'saltation': share = water.surfacePresent || air.wind.frictionSpeedMS < minWindFrictionMps! ? 0 : air.sky.dust.opticalDepth; break;
      case 'vent': share = Number(nearVent && water.surfacePresent && water.liquid === 'lava' && water.warmthK >= minLavaTemperatureK!); break;
      case 'strike': continue;
      default: return unhandled(birth);
    }
    if (share > 0) {
      const baseM = site.surface.waterLevelM ?? site.surface.groundHeightAtOriginM;
      const made = bornIn(site, design, baseM, site.widthM, 0, share);
      if (made) sources.push(made);
    }
  }
  return succeeded(sources);
}
