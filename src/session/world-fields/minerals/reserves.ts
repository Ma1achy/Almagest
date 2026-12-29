import { len, unit } from '../../../core/math/vec';
import { CELLS, faceOf, finestLevel, texelM } from '../../../core/math/geometry/cube';
import { log2, two } from '../../../core/math/det';
import { failed, succeeded } from '../../../core/result';
import type { Climate } from '../../../makers/land/climate/gives';
import { mineralGround, type MineralGround, type MiningCraft } from '../../../makers/land/minerals/availability';
import type { Minerals, MineralSurvey } from '../../../makers/land/minerals/gives';
import { coverOf } from '../../../makers/land/planet-sites/land/ground/cover';
import { sheet, world } from '../../../makers/land/planet-sites/land/ground/relief';
import { steep } from '../../../makers/land/planet-sites/land/ground/tangent';
import type { SurfaceRecipe } from '../../../makers/land/planet-sites/living/gives';
import { get } from '../../../makers/land/terrain/history/state';
import { RESOURCE_SURVEY_LEVEL, surfaceCells } from '../../../makers/life/biospheres/fields';
import type { Answer, PlaceAsked, Spot } from '../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../universe/address/place-key';

export const TOP_METRE: MiningCraft = { maxDepthM: 1, minGradeShare: 0 };

export function mineralReservesAt(
  asked: PlaceAsked, parts: PlaceParts, surface: SurfaceRecipe | undefined, climate: Climate | undefined, minerals: Minerals,
): Required<Pick<Minerals, 'groundResources' | 'survey' | 'reserves'>> {
  const terrain = surface && world(surface.land, surface.radiusM);
  const read = (spot: Spot, areaM2: number, craft: MiningCraft): Answer<MineralGround> => {
    if (!surface || !terrain) return failed({ kind: 'part-not-in-yet', what: 'a measured surface for land and soil reserves' });
    const length = len(spot.direction);
    if (!(Number.isFinite(length) && length > 0 && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
      return failed({ kind: 'outside-law', law: 'mineral reserves', says: 'Give a finite direction and a positive cell size in metres' });
    }
    const direction = unit(spot.direction, length), { radiusM } = terrain;
    const level = Math.min(finestLevel(radiusM), Math.max(0, Math.round(log2(texelM(radiusM, 0) / spot.cellM))));
    const { face, u, v } = faceOf(direction), half = CELLS / 2 * two(level);
    const page = sheet(terrain, face, level, (u + 1) * half - 1, (v + 1) * half - 1, 3, 3);
    const heightM = page.h[4]!, slope = len(steep(terrain, face, level, page, 1, 1));
    const place: Spot = { ...spot, direction, heightM };
    const rock = minerals.at(place);
    if (!rock.ok) return rock;
    const air = climate?.at(place);
    if (air && !air.ok) return air;
    const land = !(air?.value.isSea && minerals.profile.airSea.sea);
    const weather = surface.weathering;
    const cover = coverOf({
      ...weather, age: Math.min(weather.age, rock.value.formation.crustAgeGyr * 1e9),
      ...air && { T: air.value.annualMeanKelvin, rain: air.value.annualRainMYr },
    }, rock.value, heightM, slope);
    if (!cover.ok) return cover;
    return mineralGround(rock.value, areaM2, heightM, land, get(cover.value.state, 'cover'), craft);
  };

  const survey: NonNullable<Minerals['survey']> = (craft): Answer<MineralSurvey> => {
    const regions: MineralSurvey['regions'][number][] = [], reachableOreKg: Record<string, number> = {};
    for (const { cell, spot, areaM2 } of surfaceCells(minerals.radiusM, RESOURCE_SURVEY_LEVEL)) {
      const sampled = read(spot, areaM2, craft);
      if (!sampled.ok) return sampled;
      const region = sampled.value;
      for (const ore of region.ores) reachableOreKg[ore.kind] = (reachableOreKg[ore.kind] ?? 0) + ore.reachableKg;
      regions.push({ ...region, address: placeKey({ ...parts, ground: cell }) });
    }
    const total = (of: (region: MineralSurvey['regions'][number]) => number) => regions.reduce((sum, region) => sum + of(region), 0);
    const landM2 = total(region => region.landM2), arableEquivalentM2 = total(region => region.arableEquivalentM2);
    const oreLandM2 = total(region => region.ores.some(ore => ore.reachableKg > 0 && ore.kind !== 'evaporite-salt') ? region.landM2 : 0);
    return succeeded({
      address: asked.address, moment: String(asked.moment), regions, landM2, arableEquivalentM2, reachableOreKg,
      waterShare: 1 - landM2 / total(region => region.areaM2),
      arableShare: landM2 > 0 ? arableEquivalentM2 / landM2 : 0, oreRichness: landM2 > 0 ? oreLandM2 / landM2 : 0,
      uraniumKg: total(region => region.uraniumKg),
      reliefM: landM2 > 0 ? total(region => region.landM2 * Math.max(0, region.elevationM)) / landM2 : 0,
      missing: [{ kind: 'part-not-in-yet', what: 'ore bodies beneath the weathered cover' }],
    });
  };

  let normal: Answer<MineralSurvey> | undefined;
  return {
    groundResources: (spot, craft) => read(spot, spot.cellM * spot.cellM, craft),
    survey,
    reserves: () => normal ??= survey(TOP_METRE),
  };
}
