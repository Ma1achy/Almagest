import { globeSoon } from '../deep-field/globe';
import { attemptAsync, failed, succeeded } from '../../core/result';
import { existingWork } from '../../engine/run/jobs/index';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import { SHORE_HALF_M, shoreProbes } from '../../makers/land/waters/shore/frame';
import { shoreSea } from '../../makers/land/waters/shore/sea';
import { watersWorldOf } from '../../kinds/land/planet/living/sea/waters-of';
import { channelAt } from '../../makers/land/waters/channel/reading';
import { liquidDensityKgM3 } from '../../makers/land/waters/liquids';
import { openWaters, type WaterReading, type WatersFace, type WatersFault } from '../../makers/land/waters/face';
import type { RainForRunoff } from '../../makers/land/waters/rivers/runoff';
import { sayWatersFault } from '../../makers/land/waters/verb';
import { swellTracks } from './storms';
import { tracksSoon } from './ahead-jobs';
import type { Answer, AnswerFault, Faces, PlaceAsked, Spot, Take, UniverseAsked } from '../../universe/address/faces';
import { figureRiseM, levelUp } from '../../makers/land/planet-sites/land/ground/datum-radius';
import { YEAR_S } from '../../universe/time/clock';
import { wet } from '../../makers/land/planet-sites/wet';
import { waterAccess, waterSupply, type WaterSupply } from './supply';

export const watersFault = (fault: WatersFault): AnswerFault => fault.kind === 'surface-forcing' ? fault.cause
  : { kind: 'outside-law', law: 'waters', says: sayWatersFault(fault) };

const rainMmHToMetresPerYear = (rainMmH: number): number => rainMmH * YEAR_S / (3600 * 1000);

// source: OURS, a shore is solved anew when its tide has moved by a tenth of a metre
const LEVELS = 10;

interface DatedWaters extends WatersFace {
  swellsSoon?(): Promise<void>;
  readonly riseM: (direction: Spot['direction']) => number;
  readonly levelUp: (direction: Spot['direction']) => WaterReading['levelUp'];
  readonly hasRainCycle: boolean;
  readonly land: Land;
}

export async function watersAtDate(take: Take, asked: PlaceAsked, universe?: UniverseAsked): Promise<Answer<DatedWaters>> {
  const planets = await take('planet');
  if (!planets.ok) return planets;
  const found = await planets.value.of(asked);
  if (!found.ok) return found;
  const { system, body } = found.value;
  if (body.make === 'giant' || body.make === 'neptune') return failed({ kind: 'nothing-there', address: asked.address, what: 'surface on which water can collect' });
  const crust = await take('crust');
  if (!crust.ok) return crust;
  const openedSurface = await crust.value.of(asked);
  if (!openedSurface.ok) return openedSurface;
  const surface = openedSurface.value.surface;
  if (!surface?.planet) return failed({ kind: 'part-not-in-yet', what: 'the surface and atmospheric inputs to the water cycle' });
  const { planet, radiusM } = surface;
  const climates = await take('climate');
  if (!climates.ok) return climates;
  const climate = await climates.value.of(asked);
  if (!climate.ok) return climate;
  const weather = planet.pressure > 0 ? await weatherAtDate(take, asked) : succeeded(undefined);
  if (!weather.ok) return weather;
  const air = weather.value;
  const held = await globeSoon(planet, radiusM, asked.address);
  if (!held.ok) return held;
  const globe = held.value;
  const world = watersWorldOf({ planet, globe, radiusM, system, bodyId: body.id });
  const rainAt = air?.rainAt;
  let tracks: ReturnType<typeof swellTracks> | undefined;
  const swellsSoon = universe && (async () => { tracks ??= await tracksSoon(universe, asked); });
  const opened = openWaters({
    ...world,
    stormTracks: () => tracks ?? swellTracks(air, asked.moment),
    ...(rainAt && {
      rainForRunoff: (cellM): RainForRunoff => (direction, moment): Answer<{ readonly rainToNormal: number }> => {
        const rain = rainAt({ direction, cellM }, moment);
        if (!rain.ok) return rain;
        const normalRainMYr = world.climateAt(direction).rainMYr;
        if (!(normalRainMYr > 0)) return failed({ kind: 'part-not-in-yet', what: 'a rainfall budget for this runoff source' });
        return succeeded({ rainToNormal: rainMmHToMetresPerYear(rain.value) / normalRainMYr });
      },
    }),
    surfaceAt(direction, cellM) {
      const spot = { direction, cellM, heightM: 10 };
      const season = climate.value.at(spot);
      if (!season.ok) return season;
      const presentAir = air && (air.windAt?.(spot) ?? failed({ kind: 'part-not-in-yet', what: 'the wind over the water' }));
      if (presentAir && !presentAir.ok) return presentAir;
      const wind = presentAir?.value;
      return succeeded({
        warmthK: season.value.seaLevelKelvin,
        rainMYr: season.value.rainMYr,
        riverSwell: season.value.riverSwell,
        currentWarmingK: season.value.currentWarmingK,
        inlandShare: world.climateAt(direction).inlandShare,
        windEastMS: wind?.eastMS ?? 0,
        windNorthMS: wind?.northMS ?? 0,
        pressureAnomalyPa: presentAir?.value.pressureAnomalyPa ?? 0,
      });
    },
  });
  return opened.ok ? succeeded({ ...opened.value, ...swellsSoon && { swellsSoon }, hasRainCycle: wet(planet), land: surface.land, riseM: direction => figureRiseM(surface.land?.datum, radiusM, direction),
    levelUp: direction => surface.land?.datum && levelUp({ radiusM, land: surface.land }, direction) }) : failed(watersFault(opened.error));
}

export const overFigure = (water: WaterReading, direction: Spot['direction'], figure?: Pick<DatedWaters, 'riseM' | 'levelUp'>): WaterReading =>
  figure ? { ...water, figureRiseM: figure.riseM(direction), levelUp: figure.levelUp(direction) } : water;

async function weatherAtDate(take: Take, asked: PlaceAsked) {
  const weather = await take('weather');
  return weather.ok ? weather.value.of(asked) : weather;
}

export function watersFrom(take: Take, universe?: UniverseAsked): Faces['waters'] {
  return { of: async asked => {
    const waters = await watersAtDate(take, asked, universe);
    if (!waters.ok) return waters;
    const { swellsSoon } = waters.value;
    const read = ({ direction, cellM, heightM, mean }: Spot & { readonly mean?: boolean }): Answer<WaterReading> => {
      const sample = waters.value.at({ dir: direction, footprintM: cellM, subSurfaceDepthM: heightM === undefined ? 0 : Math.max(0, -heightM), mean }, asked.moment);
      return sample.ok ? sample : failed(watersFault(sample.error));
    };
    const at = (spot: Spot): Answer<WaterReading> => {
      const sample = read(spot);
      return sample.ok ? succeeded(overFigure(sample.value, spot.direction, waters.value.land.datum && waters.value)) : sample;
    };
    return succeeded({
      at, holdsNone: waters.value.holdsNone, dryAt: ({ direction, cellM }) => waters.value.dryAt({ dir: direction, footprintM: cellM }, asked.moment), ...swellsSoon && { swellsSoon },
      accessAt(spot) {
        const sample = at(spot);
        return sample.ok ? succeeded(waterAccess(sample.value, asked.moment)) : sample;
      },
      async supply(): Promise<Answer<WaterSupply>> {
        if (!waters.value.hasRainCycle) {
          return failed({ kind: 'nothing-there', address: asked.address, what: 'freshwater runoff in this sterile water cycle' });
        }
        return waterSupply(asked, waters.value.world.radiusM, waters.value.world.riverRouting?.(), take);
      },
      floatAt(body, { direction, cellM }) {
        const floating = waters.value.float(body, { dir: direction, footprintM: cellM }, asked.moment);
        return floating.ok ? floating : failed(watersFault(floating.error));
      },
      channelAt(spot) {
        const sample = read(spot);
        if (!sample.ok) return sample;
        const { liquidRecord, warmthK, saltGKg, bedHeightM } = sample.value, world = waters.value.world;
        const found = liquidRecord && channelAt(world, {
          dir: spot.direction, footprintM: spot.cellM, groundM: bedHeightM, gravityMS2: world.gravityMS2, warmthK,
          liquidDensityKgM3: liquidDensityKgM3(liquidRecord, warmthK, saltGKg, world.pressurePa),
        });
        return found ? succeeded(found) : failed({ kind: 'nothing-there', address: asked.address, what: 'river near this place' });
      },
      async shoreAt(tile) {
        const { land, world: { radiusM } } = waters.value, probed = shoreProbes(tile, radiusM).map(direction => at({ direction, cellM: SHORE_HALF_M }));
        const seas = probed.flatMap(sample => sample.ok && sample.value.surfacePresent ? sample.value : []);
        const sea = shoreSea(seas.reduce<WaterReading | undefined>((a, b) => a && a.wave.significantHeightM >= b.wave.significantHeightM ? a : b, undefined)?.wave), jobs = existingWork();
        if (!sea || !jobs) return succeeded(undefined);
        const levelM = Math.round(LEVELS * seas[0]!.stillLevelM) / LEVELS;
        const { askShore } = await import('../../kinds/land/planet/requests');
        return attemptAsync(() => askShore(jobs, { land, radiusM, tile, levelM, sea }), why => ({ kind: 'not-loaded', face: 'waters', why: String(why) } as const));
      },
      runoffAt({ direction, cellM }) {
        const sample = waters.value.runoff({ dir: direction, footprintM: cellM }, asked.moment);
        return sample.ok ? sample : failed(watersFault(sample.error));
      },
    });
  } };
}
