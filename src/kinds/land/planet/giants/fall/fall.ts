import * as det from '../../../../../core/math/det';
import { dot } from '../../../../../core/math/vec';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { glowOf, holdersAt } from '../../../../../makers/cosmos/interiors/places/holds';
import type { InsideProfile } from '../../../../../makers/cosmos/interiors/records';
import { insideAtDepth } from '../../../../../makers/cosmos/interiors/face';
import { deckExtinctionPerM, giantWeatherAt } from '../../../../../makers/land/weather/giants';
import { starFluxWm2, type GiantRecord, type WeatherWorld } from '../../../../../makers/land/weather/records';
import { sunElevationRad } from '../../../../../makers/land/weather/sun';
import type { Body } from '../../../../../universe/systems/record';
import type { Moment } from '../../../../../universe/time/clock';
import { stackAt } from '../deep/stack';
import { airOf } from './air';
import { levelAt, type Level } from './column';
import { glowWm2, lightThrough, rayleighPerM, sightM, type Colour } from './light';
import { ringPasses, towardStar } from './rings';

export interface Falling {
  readonly record: GiantRecord;
  readonly world: WeatherWorld;
  readonly profile: InsideProfile;
  readonly ring: Body['ring'];
}

export interface Deck { readonly gas: string; readonly baseBar: number; readonly baseM: number; readonly thicknessM: number; readonly extinctionPerKm: number; readonly cover: number }

export interface FallSample extends Level {
  readonly windEastMS: number;
  readonly windNorthMS: number;
  readonly upMS: number;
  readonly in: readonly string[];
  readonly sightM: number;
  readonly starHeightDeg: number;
  readonly ringPasses: number;
  readonly sunlight: Colour;
  readonly sunWm2: number;
  readonly glowWm2: number;
  readonly glows: boolean;
  readonly stormCover: number;
  readonly lightningPerKm2H: number;
  readonly holds: readonly string[];
}


// source: the weather says how much of the sky a deck covers, the air over the place where it lies.
const covered = (falling: Falling, direction: Vector3, moment: Moment) => {
  const cover = giantWeatherAt(falling.record, falling.world, direction, 0, moment).bandCloudCover;
  return stackAt(falling, direction).decks.map(deck => ({ ...deck, cover }));
};

export function decksAt(falling: Falling, direction: Vector3, moment: Moment): readonly Deck[] {
  return covered(falling, direction, moment).map(deck => ({
    gas: deck.condensate.name, baseBar: deck.cloudBasePressurePa / 1e5, baseM: deck.cloudBaseAltitudeM,
    thicknessM: deck.thicknessM, extinctionPerKm: deck.extinctionPerM * 1000 * deck.cover, cover: deck.cover,
  }));
}

export function fallSampleAt(falling: Falling, direction: Vector3, bar: number, moment: Moment): FallSample {
  const { record, world, profile, ring } = falling, air = airOf(world);
  const level = levelAt(record, air, profile, direction, bar);
  const weather = giantWeatherAt(record, world, direction, level.altitudeM, moment);
  const decks = covered(falling, direction, moment);
  let cloudDepth = 0, cloudPerM = 0;
  const within: string[] = [];
  for (const deck of decks) {
    const here = deckExtinctionPerM(deck, level.altitudeM);
    cloudPerM += here;
    cloudDepth += level.altitudeM >= deck.cloudBaseAltitudeM ? here * deck.thicknessM
      : deck.extinctionPerM * deck.cover * deck.thicknessM;
    if (deck.cover > 0 && level.altitudeM >= deck.cloudBaseAltitudeM && level.altitudeM < deck.cloudBaseAltitudeM + deck.thicknessM) within.push(deck.condensate.name + ' cloud');
  }
  const elevation = sunElevationRad(world, direction, moment);
  const starUp = det.sin(elevation);
  const radiusM = world.radiusM + level.altitudeM;
  const place: Vector3 = [radiusM * direction[0], radiusM * direction[1], radiusM * direction[2]];
  const passes = starUp > 0 ? ringPasses(ring, place, towardStar(world, direction, moment)) : 1;
  const reaching = lightThrough({ bar, cloudDepth, gravityMS2: world.gravityMS2, molarKg: world.molarMassKg }, starUp);
  const sunlight: Colour = [reaching[0] * passes, reaching[1] * passes, reaching[2] * passes];
  const [eastMS, northMS] = eastNorth(direction, weather.windTangentMS);
  const deeper = bar > 100 ? insideAtDepth(profile, Math.max(0, -level.altitudeM)) : null;
  if (deeper?.ok) within.push(deeper.value.zoneName.toLowerCase());
  // source: Kaspi et al. 2018 Nature 555, 223, the jets die away over some tens of bars; the weather law ends at 100 bar and this carries it on.
  const jetShare = bar > 100 ? det.exp(-(bar - 100) / 30) : 1;
  return {
    ...level,
    windEastMS: eastMS * jetShare, windNorthMS: northMS * jetShare, upMS: weather.verticalWindMS * jetShare + (deeper?.ok ? deeper.value.flowMs * (1 - jetShare) : 0),
    in: within, sightM: sightM(cloudPerM + rayleighPerM(level.densityKgM3, world.molarMassKg)),
    starHeightDeg: elevation * 180 / Math.PI, ringPasses: passes, sunlight,
    sunWm2: starFluxWm2(world) * Math.max(0, starUp) * (sunlight[0] + sunlight[1] + sunlight[2]) / 3,
    glowWm2: glowWm2(level.warmthK), glows: glowOf(level.warmthK).seen,
    stormCover: weather.activeStormCover, lightningPerKm2H: within.includes('water cloud') ? weather.lightningRatePerKm2H : 0,
    holds: holdersAt(bar * 1e5, level.warmthK).map(holder => holder.name),
  };
}

function eastNorth(direction: Vector3, wind: Vector3): [number, number] {
  const across = det.hypot(direction[0], direction[1]);
  if (across < 1e-9) return [wind[0], wind[1]];
  const east: Vector3 = [-direction[1] / across, direction[0] / across, 0];
  const north: Vector3 = [-direction[2] * east[1], direction[2] * east[0], across];
  return [dot(wind, east), dot(wind, north)];
}
