import { waterOn } from '../../../core/physics/matter/weather/wet';
import { failed, succeeded } from '../../../core/result';
import type { CultivatedLife, FarmRegion, FieldSeason } from '../../../makers/built/farmland/gives';
import { cropCalendar, cropStage } from '../../../makers/built/farmland/season';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { localToSphereDir } from '../../../makers/built/settlements/world';
import { aboveZero } from '../../../universe/systems/air/climate/math';
import { seasonStateAt } from '../../../makers/land/climate/sample';
import { WEATHER_SPREAD_K } from '../../../makers/land/climate/solve/state';
import type { Life } from '../../../makers/life/biospheres/gives';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

// source: SI Brochure, one day is 86,400 seconds.
const dayS = 86_400;

function cultivated(life: Life): life is Life & CultivatedLife {
  return 'cropRecipes' in life && typeof life.cropRecipes === 'function';
}

export async function fieldSeason(take: Take, asked: PlaceAsked, regions: readonly FarmRegion[], fieldAddress: string,
  radiusM: number): Promise<Answer<FieldSeason>> {
  const absent = failed({ kind: 'nothing-there', address: fieldAddress, what: 'a field at this date' });
  for (const region of regions) for (const cell of region.cells) {
    const field = cell.fields.find(field => field.address === fieldAddress);
    if (!field) continue;
    if (field.use === 'pasture') return failed({ kind: 'part-not-in-yet', what: 'forage and the herds eating it' });
    const direction: Vec3 = [...localToSphereDir(region.centre, ...field.centreM, radiusM)];
    const spot = { direction, cellM: Math.sqrt(field.planAreaM2) };
    const life = await atPlace(take, 'life', asked);
    if (!life.ok) return life;
    if (!cultivated(life.value)) return failed({ kind: 'part-not-in-yet', what: 'crop recipes for living species' });
    const recipes = life.value.cropRecipes(spot);
    if (!recipes.ok) return recipes;
    const web = life.value.web(spot);
    if (!web.ok) return web;
    const ground = web.value.place.dry;
    if (!ground) return failed({ kind: 'nothing-there', address: fieldAddress, what: 'dry ground for a crop' });
    const growth = new Map(web.value.species.map(species => [species.record.id, species.growsGM2Yr]));
    const choices = recipes.value.filter(recipe => growth.has(recipe.speciesId) && recipe.food === field.use);
    choices.sort((a, b) => growth.get(b.speciesId)! - growth.get(a.speciesId)! || (a.speciesId < b.speciesId ? -1 : Number(a.speciesId > b.speciesId)));
    const climate = await atPlace(take, 'climate', asked);
    if (!climate.ok) return climate;
    const { sky } = climate.value;
    const monthDays = sky.yearS / dayS / ground.monthlyWarmthC.length;
    for (const recipe of choices) {
      const months = ground.monthlyWarmthC.map(warmthC => ({ warmthC,
        growthKDays: monthDays * aboveZero(warmthC - recipe.growthAboveC, WEATHER_SPREAD_K) }));
      const calendar = cropCalendar(recipe, months, sky.yearS, field.soilFertility, field.address);
      if (!calendar.ok) {
        if (calendar.error.kind === 'nothing-there') continue;
        return calendar;
      }
      const water = await atPlace(take, 'waters', asked);
      if (!water.ok) return water;
      const surface = waterOn(water.value, spot);
      if (!surface.ok) return surface;
      const stage = surface.value ? 'flooded' : cropStage(calendar.value, seasonStateAt(sky, asked.moment).yearTurn);
      return succeeded({ stage, calendar: calendar.value });
    }
    return failed({ kind: 'nothing-there', address: fieldAddress, what: 'an edible crop suited to this field' });
  }
  return absent;
}
