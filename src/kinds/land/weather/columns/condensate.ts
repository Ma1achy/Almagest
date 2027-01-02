import { WATER_VAPOUR, type VapourRecord } from '../../../../core/physics/matter/vapour';
import { clamp, dot, len } from '../../../../core/math/vec';
import { PARTICLE_DESIGNS } from '../../../../makers/shared/particles/designs';
import { fallingRateMmH, precipitationShare } from '../../../../engine/simulate/particles/shower';
import type { WeatherSample } from '../../../../makers/land/weather/sky/column';
import { extinctionPerKm } from '../../../../core/physics/light/dust/extinction';
import { rainExtinctionPerKm } from '../../../../makers/land/weather/sky/precip';
import { cloudShare, type Footprint } from '../../../../makers/shared/particles/cover';
import { parcels } from './parcels';

function shower(air: WeatherSample, place: Footprint, lowM: number, highM: number) {
  const rain = air.sky.precipitation;
  if (!rain || (rain.kind === 'none' && !rain.virga)) return 0;
  const bottom = Math.max(0, lowM), top = Math.min(rain.cloudBaseM, highM);
  if (bottom >= top) return 0;
  const rate = fallingRateMmH(rain, (bottom + top) / 2);
  return rainExtinctionPerKm(rate * precipitationShare(air.sky, place)) * (top - bottom) / (highM - lowM);
}

export function condensate(air: WeatherSample, place: Footprint, lowM: number, highM: number, forms = parcels(air), samples: 1 | 2 = 1) {
  const { sky: { dust }, lift } = air;
  let waterKgM3 = 0, iceKgM3 = 0, extinction = 0, radiusSum = 0, indexSum = 0, clear = 1;
  let rainPerKm = forms.some(form => form.read && form.tower) ? 0 : shower(air, place, lowM, highM);
  function add(baseM: number, topM: number, perKm: number, ice: number, radiusUm: number, substance: VapourRecord = air.vapour) {
    const spanM = Math.min(highM, topM) - Math.max(lowM, baseM);
    if (!(spanM > 0 && perKm > 0)) return;
    const mean = perKm * spanM / (highM - lowM);
    // source: weather/sky/clouds.ts, 40 μm ice. Report water-equivalent mass for all condensates.
    const effectiveUm = (1 - ice) * radiusUm + ice * 40;
    const mass = mean / extinctionPerKm(1, effectiveUm, WATER_VAPOUR.liquidDensityKgM3);
    waterKgM3 += mass;
    iceKgM3 += mass * ice;
    extinction += mean;
    radiusSum += mean * effectiveUm;
    if (substance) indexSum += mean * substance.refractiveIndex;
  }
  function rising(baseM: number, topM: number, perKm: number) {
    const bottom = Math.max(baseM, lowM), top = Math.min(topM, highM);
    const freeze = clamp(lift.freezingLevelM, bottom, top);
    const frozen = clamp(lift.glaciationLevelM, freeze, top);
    add(bottom, freeze, perKm, 0, 8);
    if (frozen > freeze) {
      const ice = ((freeze + frozen) / 2 - lift.freezingLevelM) / (lift.glaciationLevelM - lift.freezingLevelM);
      add(freeze, frozen, perKm, ice, 8);
    }
    add(frozen, top, perKm, 1, 8);
  }
  for (const form of forms) {
    const bottomM = Math.max(lowM, form.baseM), endM = Math.min(highM, form.topM);
    if (bottomM >= endM) continue;
    const grains = form.sheet?.grains;
    if (grains) {
      const { width, stepM, samples, crest, frame } = grains;
      const height = samples.length / width;
      const reachM = place.cellM / 2;
      const alongM = frame ? dot(place.surfaceM, frame.along) : 0;
      const acrossM = frame ? dot(place.surfaceM, frame.across) : 0;
      const offsetM = frame ? frame.surfaceM - len(place.surfaceM) : 0;
      const axis = (count: number, offset: number) => {
        const centre = (count - 1) / 2 + offset / stepM;
        const half = reachM / stepM;
        const start = Math.max(0, Math.floor(centre - half + 0.5)), end = Math.min(count, Math.ceil(centre + half + 0.5));
        const share = (i: number) => (Math.min(centre + half, i + 0.5) - Math.max(centre - half, i - 0.5)) / Math.min(count, 2 * half);
        return { start, end, share };
      };
      const x = axis(width, alongM), y = axis(height, acrossM);
      let covered = 0;
      for (let j = y.start; j < y.end; j++) for (let i = x.start; i < x.end; i++) {
        const grain = samples[j * width + i]!;
        if (!grain.radiusUm) continue;
        const share = x.share(i) * y.share(j);
        const spanM = Math.min(endM, grain.topM + offsetM) - Math.max(bottomM, grain.baseM + offsetM);
        if (share <= 0 || spanM <= 0) continue;
        // source: area of the triangular saturation surplus over the full depth of the sheet.
        const weight = share * spanM / (2 * (highM - lowM));
        const mean = grain.extinctionPerKm * weight;
        waterKgM3 += grain.massKgM3 * weight;
        iceKgM3 += grain.massKgM3 * weight * form.iceShare!;
        extinction += mean;
        radiusSum += mean * grain.radiusUm;
        indexSum += mean * crest.gas.refractiveIndex;
        covered += share;
      }
      clear *= 1 - Math.min(1, covered);
      continue;
    }
    let covered = 0, density = 0, ice = 0, rain = 0;
    for (let i = 0; i < samples; i++) {
      const heightM = (bottomM + endM) / 2 + (endM - bottomM) * ((i + 0.5) / samples - 0.5);
      if (form.read) {
        const parts = form.read(place, heightM);
        density += parts.liquid;
        ice += parts.ice;
        rain += parts.rain;
        covered += parts.cover;
        continue;
      }
      const share = cloudShare(place, form.cause, form.widthM, form.cover);
      covered += share;
      density += share;
    }
    clear *= 1 - covered / samples;
    if (form.read) {
      add(bottomM, endM, density / samples, 0, form.radiusUm, form.condensate);
      add(bottomM, endM, ice / samples, 1, form.radiusUm, form.condensate);
      rainPerKm += rain / samples * (endM - bottomM) / (highM - lowM);
      continue;
    }
    const perKm = form.extinctionPerKm * density / samples;
    if (form.iceShare === undefined) rising(bottomM, endM, perKm);
    else add(bottomM, endM, perKm, form.iceShare, form.radiusUm, form.condensate);
  }
  const mixedM = air.wind.mixedDepthM;
  const dustDepthM = Math.max(0, Math.min(highM, mixedM) - Math.max(lowM, 0));
  const rain = air.sky.precipitation?.kind === 'snow' ? PARTICLE_DESIGNS.snow! : PARTICLE_DESIGNS.rain!;
  const [leastM, mostM] = rain.parts.body.diameterRangeM;
  // source: mean radius of the particle design's uniform diameter distribution, converted to μm.
  const rainUm = (leastM + mostM) * 1e6 / 4;
  const total = rainPerKm + extinction;
  if (rainPerKm) indexSum += rainPerKm * air.vapour.refractiveIndex;
  return { waterKgM3, iceShare: waterKgM3 ? iceKgM3 / waterKgM3 : 0, extinctionPerKm: extinction,
    cover: 1 - clear, rainPerKm, radiusUm: total ? (radiusSum + rainPerKm * rainUm) / total : 0,
    refractiveIndex: total ? indexSum / total : 0,
    dustOpticalDepth: mixedM > 0 ? dust.opticalDepth * dustDepthM / mixedM : 0 };
}
