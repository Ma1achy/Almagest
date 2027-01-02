import { atPlace } from '../../engine/run/fields/addressed';
import { succeeded } from '../../core/result';
import type { PlaceAsked, Spot, Take } from '../../universe/address/faces';

export async function depositSources(take: Take, asked: PlaceAsked) {
  const [rock, air, water] = await Promise.all([
    atPlace(take, 'minerals', asked), atPlace(take, 'climate', asked), atPlace(take, 'waters', asked),
  ]);
  const samples = (spot: Spot) => ({
    strata: rock.ok ? rock.value.at(spot) : rock,
    sky: air.ok ? air.value.at(spot) : air,
    liquid: water.ok ? water.value.at(spot) : water,
  });
  const deposits = (spot: Spot) => {
    const { strata, sky, liquid } = samples(spot);
    const transport = liquid.ok && liquid.value.surfacePresent
      ? succeeded({ by: liquid.value.liquid, velocityMS: liquid.value.flowVectorBodyMS })
      : sky.ok ? succeeded({ by: 'wind' as const, velocityMS: sky.value.windMS }) : sky;
    return {
      transport,
      minerals: strata.ok ? succeeded({ why: strata.value.why, rock: strata.value.rockId,
        ...strata.value.matter, ...strata.value.formation }) : strata,
      climate: sky.ok ? succeeded({ windMS: sky.value.windMS, snowCover: sky.value.snowCover,
        annualRunoffMYr: sky.value.annualRunoffMYr, soilWetness: sky.value.soilWetness,
        kelvin: sky.value.kelvin, sunlightWm2: sky.value.sunlightWm2 }) : sky,
      waters: liquid.ok ? succeeded({ surfacePresent: liquid.value.surfacePresent, liquid: liquid.value.liquid,
        flowVectorBodyMS: liquid.value.flowVectorBodyMS, depthM: liquid.value.depthM, waterTableM: liquid.value.waterTableM,
        bodyKind: liquid.value.bodyKind, highWaterM: liquid.value.harbour.highWaterM,
        tidalRangeM: liquid.value.harbour.tidalRangeM, significantHeightM: liquid.value.wave.significantHeightM,
        shoreWetnessShare: liquid.value.wave.shoreWetnessShare,
        swashDepthM: liquid.value.wave.swashDepthM, saltGKg: liquid.value.saltGKg, riverDischargeM3S: liquid.value.riverDischargeM3S }) : liquid,
    };
  };
  return { samples, deposits };
}

export async function sources(take: Take, asked: PlaceAsked) {
  const [base, web, terrain] = await Promise.all([
    depositSources(take, asked), atPlace(take, 'life', asked), atPlace(take, 'ground', asked),
  ]);
  const life = (spot: Spot) => web.ok ? web.value.web(spot) : web;
  const evidence = (spot: Spot) => {
    const living = life(spot);
    const ground = terrain.ok ? terrain.value.at(spot) : terrain;
    return { ...base.deposits(spot), ground, life: living.ok ? succeeded(living.value.cover) : living };
  };
  return { ...base, life, evidence };
}
export type Sources = Awaited<ReturnType<typeof sources>>;
