import { figureRiseM, plumbUp, standingOn } from '../../../../../makers/land/planet-sites/land/ground/datum';
import type { PageGround } from '../page/addressed';
import { cornersM } from '../page/districted';
import { WIDEST_STREWN_M } from '../../../../../makers/land/planet-sites/made/strewn';
import { COVER_LENGTH_M } from '../../../../../makers/land/planet-sites/land/ground/skin';
import { Traces } from '../../../../../makers/land/planet-sites/land/ground/traces';
import { direction as directionAt, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { liftOf } from '../../../../../makers/land/planet-sites/wet';
import { get } from '../../../../../makers/land/terrain/history/state';
import { districts } from '../district';
import { patchOf } from './ask';
import { elevation, reliefOf, weatheringOf } from './weathering';
import { len, sub, unit } from '../../../../../core/math/vec';
import { broken, failed, succeeded } from '../../../../../core/result';
import { atPlace } from '../../../../../engine/run/fields/addressed';
import type { ThingGround } from '../../../../../engine/run/things/gives';
import type { ContactGround } from '../../../../../engine/simulate/solid/gives';
import type { IncisedSheet } from '../../../../../makers/land/planet-sites/living/ground/relief';
import { coverOf } from '../../../../../makers/land/planet-sites/land/ground/cover';
import { pageEdits, savedHeightM } from '../../../../../makers/land/planet-sites/land/ground/edits';
import { endsOf, sheet, world } from '../../../../../makers/land/planet-sites/land/ground/relief';
import type { Answer, Face, PlaceAsked, Spot, Take } from '../../../../../universe/address/faces';
import { imaginedLand } from '../../../../../makers/land/local-ground/isles/field';
import { onStep } from '../../../../../universe/common';
import { placeKey, placeParts, type TileAt } from '../../../../../universe/address/place-key';
import { atOnce, inSlices } from '../../../../../makers/cosmos/galaxy/slices';
import { hollow, openings, roofSites, type PassageSteps } from '../passages';
import type { Ground, GroundPlace } from './gives';

export interface GroundMeasurements {
  reliefAt(spot: Spot): Answer<number>;
  heatAt(spot: Spot): Answer<number>;
}

type OpenGround = Ground & PageGround & GroundMeasurements & ThingGround & { readonly contactGround: ContactGround };

export function groundFromSetting(take: Take, value: number | undefined): Face<OpenGround> {
  return groundFrom(take, onStep(imaginedLand, value));
}

export function groundFrom(take: Take, field: number): Face<OpenGround> {
  return { async of(asked: PlaceAsked): Promise<Answer<OpenGround>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a body with ground' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), place = { ...asked, address };
    const surface = atPlace(take, 'crust', place);
    const [crust, changes, minerals, weather] = await Promise.all([
      surface, atPlace(take, 'changes', place), atPlace(take, 'minerals', place),
      surface.then(async found => {
        if (!found.ok || !found.value.surface || found.value.surface.land.small) return;
        const [water, climate] = await Promise.all([atPlace(take, 'waters', place), atPlace(take, 'climate', place)]);
        return { water, climate };
      }),
    ]);
    if (!crust.ok) return crust;
    if (!crust.value.surface) return failed({ kind: 'part-not-in-yet', what: 'ground recipe and radius from the crust' });
    const { land: recipe, radiusM, weathering } = crust.value.surface;
    const land = { ...recipe, ...recipe.planet && liftOf(recipe.planet, field) };
    if (!changes.ok) return changes;
    if (!minerals.ok) return minerals;
    const terrain = world({ ...land, edits: undefined }, radiusM);
    const dates = changes.value.tileDates;
    const hasEdits = !dates || dates.some(since => since === undefined || since <= asked.moment);
    const edits = hasEdits ? savedHeightM(changes.value, asked.moment) : undefined;
    if (edits) terrain.changeM = edits;
    const areas = weather && districts({ ...terrain, skins: undefined }, weathering, minerals.value, weather.climate, weather.water);
    const skinSteps = areas && weatheringOf(radiusM, weathering, areas);
    function* layerSteps(d: Spot['direction'], reachM: number, cellM: number, formsM = cellM) {
      if (!areas || !skinSteps) return succeeded({ skins: [], reliefSites: [] });
      const relief = yield* areas.reliefSteps(d, reachM, formsM);
      if (!relief.ok) return relief;
      yield;
      const skins = yield* skinSteps(d, reachM, cellM);
      return skins.ok ? succeeded({ skins: skins.value, reliefSites: relief.value }) : skins;
    }
    const layersAt = (...at: Parameters<typeof layerSteps>) => atOnce(layerSteps(...at));
    const passageSteps: PassageSteps = weather
      ? openings(terrain, minerals.value, weather.water, weather.climate, layerSteps)
      : function* () { return succeeded([]); };
    const passagesNear: NonNullable<Ground['passagesNear']> = (...at) => atOnce(passageSteps(...at));
    const baseLand = land, baseTerrain = terrain;
    const pageSteps = function* (tile?: TileAt): Generator<void, Answer<OpenGround>> {
      const land = { ...baseLand }, terrain = { ...baseTerrain };
      const origin = { body, frame: address, gravity: land.gravity, seed: land.seed, radiusM, land };
      if (tile) {
        const { mid, reach } = patchOf(radiusM, tile.face, tile.level, tile.i, tile.j);
        const cellM = texelM(radiusM, tile.level);
        const layers = yield* layerSteps(mid, reach + 4 * cellM, cellM, cornersM(radiusM, tile.level));
        if (!layers.ok) return layers;
        Object.assign(land, layers.value);
        Object.assign(terrain, layers.value);
        if (edits) land.edits = pageEdits(tile, edits);
        yield;
        const nearby = yield* roofSites(terrain, mid, reach, cellM, passageSteps);
        if (!nearby.ok) return nearby;
        if (nearby.value.length) origin.land = { ...land, passages: nearby.value };
      }
      const { top, bottom } = endsOf(land, radiusM);
      function measured<T>(spot: Spot, read: (terrain: ReturnType<typeof world>, direction: Spot['direction']) => T): Answer<T> {
        const length = len(spot.direction);
        if (!(length > 0 && Number.isFinite(length) && spot.cellM > 0 && Number.isFinite(spot.cellM))) {
          return failed({ kind: 'outside-law', law: 'ground', says: 'Give a finite direction and positive cell size in metres.' } as const);
        }
        const direction = unit(spot.direction, length);
        const layers = layersAt(direction, 2 * spot.cellM, spot.cellM);
        return layers.ok ? succeeded(read({ ...terrain, ...layers.value }, direction)) : layers;
      }
      const measure = (spot: Spot, traces: Traces) => measured(spot, (terrain, direction) => ({ direction, ...elevation({ ...terrain, traces }, direction, spot.cellM) }));
      return succeeded({
        land, radiusM, passagesNear, pageSteps,
        pageLand(ready) {
          const passages = origin.land.passages?.filter(ready);
          return passages?.length ? { ...land, passages } : land;
        },
        reliefAt: spot => measured(spot, (terrain, direction) => reliefOf(terrain, direction, spot.cellM)),
        heatAt(spot) {
          const read = crust.value.at(spot);
          return read.ok ? succeeded(read.value.heatWm2) : read;
        },
        at(spot): Answer<GroundPlace> {
          const traces = new Traces(4);
          const read = measure(spot, traces);
          if (!read.ok) return read;
          const { direction, heightM, rise, page } = read.value;
          const reliefM = page.reliefM?.[4] ?? heightM;
          const material = minerals.value.at({ ...spot, direction, heightM: reliefM });
          if (!material.ok) return material;
          const cover = coverOf(weathering, material.value, reliefM, len(rise));
          if (!cover.ok) return cover;
          const up = plumbUp(land.datum, direction);
          const river = terrain.living ? page as IncisedSheet : undefined;
          return succeeded({ figureRiseM: figureRiseM(land.datum, radiusM, direction), plumbUp: up, reliefM, forms: traces.forms, incisionM: river?.incisionM[4], flowM3S: river?.flowM3S[4], normal: unit(sub(up, rise)), rockId: material.value.rockId, looseM: page.skin ? traces.looseM : get(cover.value.state, 'cover') });
        },
        thingGround: {
          ground: origin,
          metresPerUnit: 1, scene: { time: asked.moment, spheres: [{ land: origin.land, planet: land.planet }] },
        },
        contactGround: {
          ...land.small && { dry: true as const },
          relief: {
            radiusM, most: top, least: bottom, top: () => top, plumb: standingOn(terrain)?.plumb,
            heights(face, level, x, y, n) {
              const d = directionAt(face, nodeAt(level, x + n / 2), nodeAt(level, y + n / 2));
              const cellM = texelM(radiusM, level);
              const local = layersAt(d, n * cellM, cellM);
              if (!local.ok) return broken('Check ground availability before reading contact heights. Missing layers: ' + local.error.kind);
              const resolved = { ...terrain, ...local.value };
              return sheet(resolved, face, level, x, y, n + 1, n + 1).h;
            },
            uncertainM(d) {
              const local = layersAt(d, WIDEST_STREWN_M, COVER_LENGTH_M / 4);
              return local.ok ? 0 : null;
            },
          },
          nearby(atM, radiusM) {
            const passages = passagesNear(atM, radiusM);
            return passages.ok ? succeeded({ groups: [], caves: passages.value.map(hollow) }) : passages;
          },
        },
      });
    };
    return inSlices(pageSteps(parts.value.ground));
  } };
}
