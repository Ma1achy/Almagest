import { pressurePerDensityM2S2 } from '../../../core/physics/matter/gas-scale';
import { failed, succeeded } from '../../../core/result';
import { molar } from '../../../makers/land/planet-sites/living/record';
import { breathOf, livesIn, MEDIA } from '../../../makers/life/biospheres/habitat/media';
import type { SpeciesRecord } from '../../../makers/life/biospheres/record';
import type { PlaceSpecies, PlaceWeb } from '../../../makers/life/biospheres/web';
import { GILLS, type Habits, type Shares } from '../../../makers/life/creatures/media';
import type { HomeWorld } from '../../../makers/life/creatures/genome/species';
import type { WorldLimitsInput } from '../../../makers/life/creatures/growth/types';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';

export function speciesMedia({ media, body }: SpeciesRecord): { media: Shares; habits: Habits } {
  const main = (part: Shares) => MEDIA.reduce((a, b) => part[b] > part[a] ? b : a);
  const { lungs, gills, skin } = breathOf(media, body.massKg.value);
  return {
    media: { land: livesIn(media, 'land'), water: livesIn(media, 'water'), air: livesIn(media, 'air'), climb: livesIn(media, 'climb'), burrow: livesIn(media, 'burrow') },
    habits: {
      feeds: main(media.feeds), rests: main(media.rests), breeds: main(media.breeds),
      breath: { lungs: Number(lungs), gills: Number(gills && !lungs), skin: Number(skin) },
      ...gills && lungs && { youngBreath: GILLS },
    },
  };
}

// source: Lieth 1975 model in biospheres/web.ts, where dry primary production is 45% carbon
const dryKgKm2Yr = (carbonGM2Yr: number) => carbonGM2Yr * 1000 / 0.45;

interface HabitatReading {
  readonly world: WorldLimitsInput;
  readonly home: Omit<HomeWorld, 'seed'>;
  readonly windVectorMS: Spot['direction'];
  readonly orbitalPeriodS: number;
}
interface BodyHabitat {
  at(web: PlaceWeb, species: PlaceSpecies, media: Shares, spot: Spot): Answer<HabitatReading>;
}

export const airDensityAtKgM3 = (airShares: Readonly<Record<string, number>>, pressurePa: number, temperatureK: number) =>
  pressurePa / pressurePerDensityM2S2(temperatureK, molar(airShares));

export async function bodyHabitat(take: Take, asked: PlaceAsked, imaginedLife: boolean): Promise<Answer<BodyHabitat>> {
  const [planet, climate, weather] = await Promise.all([
    atPlace(take, 'planet', asked), atPlace(take, 'climate', asked), atPlace(take, 'weather', asked),
  ]);
  if (!planet.ok) return planet;
  if (!climate.ok) return climate;
  if (!weather.ok) return weather;
  const { sky } = climate.value;
  const sun = sky.suns.reduce<(typeof sky.suns)[number] | undefined>((brightest, star) =>
    !brightest || star.fluxWm2 > brightest.fluxWm2 ? star : brightest, undefined);
  if (!sun) return failed({ kind: 'part-not-in-yet', what: 'starlight for body growth' });
  const waters = await atPlace(take, 'waters', asked);
  const { airShares, gravityMS2, airPa, meanK, body } = planet.value;
  const home = { gravityMS2, pressurePa: airPa, airKgM3: airDensityAtKgM3(airShares, airPa, meanK), oxygenShare: airShares.o2 ?? 0, starTempK: sun.teffK, fluxWm2: sun.fluxWm2, tidallyLocked: body.locked };
  return succeeded({
    at(web: PlaceWeb, species: PlaceSpecies, media: Shares, spot: Spot): Answer<HabitatReading> {
      const wet = media.water > 0.95;
      const conditions = species.needs.values;
      const { pressurePa, oxygenShare, depthM } = conditions;
      if (pressurePa === undefined || oxygenShare === undefined || depthM === undefined) {
        return failed({ kind: 'part-not-in-yet', what: 'local pressure, oxygen and depth for body growth' });
      }
      const normal = climate.value.at(spot);
      if (!normal.ok) return normal;
      const air = weather.value.at(spot, 'sustained');
      if (!air.ok) return air;
      const airKgM3 = airDensityAtKgM3(airShares, pressurePa, air.value.temperatureK);
      const water = wet && waters.ok ? waters.value.at({ ...spot, heightM: depthM }) : undefined;
      if (wet && !waters.ok) return waters;
      if (water && !water.ok) return water;
      if (water?.ok && !water.value.present) {
        return failed({ kind: 'nothing-there', address: asked.address, what: 'water at this body sample' });
      }
      const world: WorldLimitsInput = {
        gravityMS2, oxygenShare, pressurePa,
        medium: wet ? 'water' : 'air',
        airDensityKgM3: water?.value.column.densityKgM3 ?? airKgM3,
        temperatureK: water?.value.warmthK ?? air.value.temperatureK,
        waterShare: normal.value.soilWetness,
        co2Pa: airShares.co2 === undefined ? 0 : pressurePa * airShares.co2,
        starTempK: sun.teffK, lightFluxWM2: normal.value.sunlightWm2,
        foodYieldKgKm2Yr: dryKgKm2Yr(web.matter.fixed.C),
        windSpeedMS: air.value.wind.speedMS, risingMS: air.value.wind.upMS,
        depthM: Math.max(0, -depthM), imaginedLife,
      };
      return succeeded({
        world, home, orbitalPeriodS: sky.yearS,
        windVectorMS: [air.value.wind.eastMS, air.value.wind.northMS, air.value.wind.upMS],
      });
    },
  });
}
