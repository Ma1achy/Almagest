import { gasTakes } from '../../../makers/shared/light/adapters/sky/absorption';
import { scale, unit } from '../../../core/math/vec';
import { attemptAsync, failed, succeeded } from '../../../core/result';
import type { Answer, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, type PlaceParts, type PlaceKey } from '../../../universe/address/place-key';
import type { GlowAskOptions, LampFeed, LightOf, LocalLamps, PatternHeatRecipe } from '../../../makers/shared/light/gives';
import type { CandidateLightSource } from '../../../makers/shared/light/sources/records';
import { lightAnswer, recordLight } from '../../../makers/shared/light/sources/answer';
import { openLight } from '../../../makers/shared/light/sources/open';
import { sourcesForPlace } from '../../../makers/shared/light/sources/place';
import { isEmitterRecord, matterEmissionOf, type EmitterRecord, type MatterEmission } from '../../../makers/shared/light/adapters/emit';
import type { GatheredWorldGlow, GlowFeedNote, PlacedEmitter } from '../../../makers/shared/light/feeds/gather';
import { placedToCandidates } from '../../../makers/shared/light/feeds/levels';
import { recipeHeatEmission } from './matter-spectrum';

const DEFAULT_SPOT: Spot = { direction: [1, 0, 0], cellM: 1000, heightM: 0 };
const notLoaded = (cause: unknown) => ({ kind: 'not-loaded' as const, face: 'light', why: String(cause) });

async function worldGlow(
  take: Take,
  world: PlaceAsked,
  universe: UniverseAsked,
  spot: Spot,
  options: GlowAskOptions = {},
): Promise<Answer<GatheredWorldGlow>> {
  const loaded = await attemptAsync(() => Promise.all([
    import('../../../makers/shared/light/feeds/gather'),
    import('../../../makers/land/weather/lightning'),
  ]), cause => ({ kind: 'not-loaded' as const, face: 'light', why: String(cause) }));
  if (!loaded.ok) return loaded;
  const [{ gatherWorldGlow }, { placedWeatherEmitters }] = loaded.value;
  const gathered = await gatherWorldGlow(take, world, {
    spot,
    how: universe.how,
    feeds: options.feeds,
    includeSpace: options.includeSpace,
    inCave: options.inCave,
    swimmerDisturbance01: options.swimmerDisturbance01,
    weatherFromSample: input => placedWeatherEmitters(input),
  });
  if (!gathered.ok) return gathered;
  const wantTowns = universe.how.peoples > 0 && (!options.feeds || options.feeds.includes('networks'));
  if (!wantTowns || gathered.value.emitters.some(item => item.record.family === 'towns')) {
    return gathered;
  }
  const built = await attemptAsync(() => import('./built'), notLoaded);
  if (!built.ok) return built;
  const towns = await built.value.townLights(take, world);
  const notes: GlowFeedNote[] = [...gathered.value.notes];
  const emitters: PlacedEmitter[] = [...gathered.value.emitters];
  if (towns.ok && towns.value.length > 0) {
    for (const lamp of towns.value) {
      if (typeof lamp.address !== 'string' && isEmitterRecord(lamp.address) && typeof lamp.positionAt !== 'function') {
        emitters.push({ record: lamp.address, positionAt: lamp.positionAt, radiusM: lamp.emittingRadiusM });
      }
    }
    notes.push({ face: 'networks', state: 'read', says: `Read ${towns.value.length} lit towns from networks` });
  } else if (!towns.ok) {
    notes.push({
      face: 'networks',
      state: towns.error.kind === 'off' ? 'off' : towns.error.kind === 'nothing-there' ? 'nothing-there' : 'not-in-yet',
      says: towns.error.kind,
    });
  }
  return succeeded({ ...gathered.value, emitters, notes });
}

async function matterAt(
  take: Take,
  world: PlaceAsked,
  universe: UniverseAsked,
  spot: Spot,
  extra?: EmitterRecord,
  recipe?: PatternHeatRecipe,
): Promise<Answer<readonly MatterEmission[]>> {
  const glow = await worldGlow(take, world, universe, spot);
  if (!glow.ok) return glow;
  const out: MatterEmission[] = [];
  if (recipe) {
    out.push(recipeHeatEmission(
      { sub: recipe.sub, share: recipe.share, thickM: recipe.thickM },
      recipe.temperatureK,
      recipe.areaM2,
      world.address,
      world.moment,
      {
        crackShare: recipe.crackShare,
        crackTemperatureK: recipe.crackTemperatureK,
        crackSubstanceId: recipe.crackSubstanceId,
        normal: unit(spot.direction),
      },
    ));
  }
  if (extra) out.push(matterEmissionOf(extra, world.moment));
  for (const item of glow.value.emitters) {
    out.push(matterEmissionOf(item.record, world.moment, item.drivers));
  }
  return succeeded(out);
}

async function collect(
  take: Take,
  world: PlaceAsked,
  universe: UniverseAsked,
  feeds: readonly LampFeed[],
  patches: readonly PlaceKey[] = [],
  spot?: Spot,
): Promise<Answer<LocalLamps>> {
  const place = placeParts(world.address);
  if (!place.ok || patches.length && !place.value.body || feeds.some(feed => feed === 'gas' ? !!place.value.star : !place.value.body))
    return failed({ kind: 'outside-law', law: 'Light', says: 'Use a galaxy for gas and a body for local lamps.' });
  const tiles = patches.length
    ? await attemptAsync(() => import('./patches').then(({ patchLamps }) => patchLamps(take, world, patches)), notLoaded)
    : succeeded({ ok: true as const, value: { candidates: [] as CandidateLightSource[], reflectors: [] } });
  if (!tiles.ok) return tiles;
  if (!tiles.value.ok) return tiles.value;
  const { candidates, reflectors } = tiles.value.value;
  const systemCandidates: CandidateLightSource[] = [];
  let shells: readonly CandidateLightSource[] | undefined;

  const unique = [...new Set(feeds)];
  const glowFeeds = unique.filter((feed): feed is 'fire' | 'weather' | 'life' =>
    feed === 'fire' || feed === 'weather' || feed === 'life',
  );
  if (glowFeeds.length > 0) {
    const glow = await worldGlow(take, world, universe, spot ?? DEFAULT_SPOT, { feeds: glowFeeds });
    if (!glow.ok) return glow;
    candidates.push(...placedToCandidates(glow.value.emitters), ...glow.value.directCandidates);
    systemCandidates.push(...placedToCandidates(glow.value.systemEmitters));
  }

  for (const feed of unique) {
    if (feed === 'fire' || feed === 'weather' || feed === 'life') continue;
    if (feed === 'works') {
      const built = await attemptAsync(() => import('./built'), notLoaded);
      if (!built.ok) return built;
      const found = await built.value.stationLights(take, world);
      if (!found.ok) return found;
      systemCandidates.push(...found.value.systemCandidates);
      shells = found.value.shells;
      continue;
    }
    const loader = feed === 'networks'
      ? attemptAsync(() => import('./built').then(m => m.townLights), notLoaded)
      : attemptAsync(() => import('./nebulae').then(m => m.nebulaLights), notLoaded);
    const read = await loader;
    if (!read.ok) return read;
    const lamps = await read.value(take, world);
    if (!lamps.ok) return lamps;
    for (const lamp of lamps.value) candidates.push(lamp);
  }
  return succeeded({ candidates, reflectors, systemCandidates, ...(shells && { shells }) });
}

async function patchLight(take: Take, base: Face<LightOf>, asked: PlaceAsked, parts: PlaceParts, universe: UniverseAsked): Promise<Answer<LightOf>> {
  const { galaxy, star, body, ground, thing } = parts;
  const world = { ...asked, address: placeKey({ galaxy, star, body }) };
  const gather: NonNullable<LightOf['gather']> = (feeds, patches, spot) => collect(take, world, universe, feeds, patches, spot);
  const glowAt: NonNullable<LightOf['glowAt']> = (where, options) => worldGlow(take, world, universe, where, options);
  if (!ground || thing && thing !== 'canopy') {
    if (!ground && universe.how.peoples > 0) {
      const lights = await gather(['networks', 'works']);
      if (!lights.ok) return lights;
      const found = [...lights.value.candidates!, ...lights.value.systemCandidates!, ...lights.value.shells ?? []].find(c => c.id === asked.address);
      if (found && typeof found.address !== 'string') return succeeded({ ...recordLight(found.address, asked), gather, glowAt });
    }
    return failed({ kind: 'part-not-in-yet', what: 'emission and material at ' + asked.address });
  }
  const loaded = await attemptAsync(() => Promise.all([import('./surface'), import('./patches')]), notLoaded);
  if (!loaded.ok) return loaded;
  const [{ surfaceLight }, { patchLamp }] = loaded.value;
  const patch = await surfaceLight(take, world, ground, asked.address, !!thing);
  if (!patch.ok) return patch;
  const parent = await base.of(world);
  if (!parent.ok) return parent;
  const { record, spot } = patch.value;
  const { emitter, reflector } = patchLamp(patch.value);
  const lamps = { candidates: [emitter], reflectors: [reflector] };
  const matterEmission: NonNullable<LightOf['matterEmission']> = (where, recipe) => matterAt(take, world, universe, where, record, recipe);
  const sources: LightOf['sources'] = (band, where = spot, extra, filter) => parent.value.sources(band, where, {
    ...extra, candidates: [emitter, ...extra?.candidates ?? []], reflectors: [reflector, ...extra?.reflectors ?? []],
  }, filter);
  return succeeded({ ...recordLight(record, asked), sources, lamps, gather, glowAt, matterEmission, incident: parent.value.incident,
    daylight: parent.value.daylight, at: (where): Answer<LightOf> => {
      const column = parent.value.at(where);
      return column.ok ? succeeded({ ...column.value, lamps, gather, glowAt, matterEmission,
        sources: (band, site, extra, filter) => sources(band, site ?? where, extra, filter) }) : column;
    } });
}

export function datedLight(take: Take, universe: UniverseAsked): Face<LightOf> {
  const base = openLight(take, universe);
  return { async of(asked): Promise<Answer<LightOf>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || placeKey(parts.value) !== asked.address) return base.of(asked);
    const { galaxy, star, body, ground, thing } = parts.value;
    if (ground || thing) return patchLight(take, base, asked, parts.value, universe);
    const answer = await base.of(asked);
    if (!answer.ok) {
      if (!body || answer.error.kind !== 'nothing-there') return answer;
      const nebulae = await attemptAsync(() => import('./nebulae'), notLoaded);
      if (!nebulae.ok) return nebulae;
      const clouds = await nebulae.value.nebulaLights(take, { ...asked, address: galaxy }, asked.address);
      if (!clouds.ok) return clouds;
      const cloud = clouds.value[0];
      if (!cloud) return answer;
      const first = cloud.phases[0]!;
      return succeeded({ ...recordLight(first, asked),
        gives: band => lightAnswer(cloud.emission!(asked.moment, band)),
        lamps: { candidates: [cloud] },
        takes: band => lightAnswer(gasTakes(first, band, cloud.phases)),
      });
    }
    const gather: NonNullable<LightOf['gather']> = (feeds, patches, spot) => collect(take, asked, universe, feeds, patches, spot);
    const glowAt: NonNullable<LightOf['glowAt']> | undefined = body
      ? (spot, options) => worldGlow(take, asked, universe, spot, options)
      : undefined;
    const matterEmission: NonNullable<LightOf['matterEmission']> | undefined = body
      ? (spot, recipe) => matterAt(take, asked, universe, spot, undefined, recipe)
      : undefined;
    if (star) return succeeded({ ...answer.value, gather, ...(glowAt && { glowAt }), ...(matterEmission && { matterEmission }), at: (spot): Answer<LightOf> => {
      const column = answer.value.at(spot);
      return column.ok ? succeeded({ ...column.value, gather, ...(glowAt && { glowAt }), ...(matterEmission && { matterEmission }) }) : column;
    } });
    return succeeded({ ...answer.value, gather, sources: (band, spot, lamps, filter) => {
      if (!lamps?.candidates || !spot) return answer.value.sources(band, spot, lamps, filter);
      return lightAnswer(sourcesForPlace({ ...lamps, onlyAddresses: filter?.onlyAddresses, includeEchoes: filter?.includeEchoes,
        candidates: lamps.candidates, moment: asked.moment, band,
        observerPositionM: scale(unit(spot.direction), spot.heightM ?? 0) }));
    } });
  } };
}
