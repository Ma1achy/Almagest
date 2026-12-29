import { Traces } from '../../../../../makers/land/planet-sites/land/ground/traces';
import { texelM } from '../../../../../core/math/geometry/cube';
import { liftOf } from '../../../../../makers/land/planet-sites/wet';
import { get } from '../../../../../makers/land/terrain/history/state';
import { patchOf } from './ask';
import { elevation, weatheringOf } from './weathering';
import { len, sub, unit } from '../../../../../core/math/vec';
import { failed, succeeded } from '../../../../../core/result';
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
import { placeKey, placeParts } from '../../../../../universe/address/place-key';
import { hollow, openings, roofSites } from '../passages';
import type { Ground, GroundPlace } from './gives';

export interface GroundMeasurements {
  heightAt(spot: Spot): Answer<number>;
  heatAt(spot: Spot): Answer<number>;
}

type OpenGround = Ground & GroundMeasurements & ThingGround & { readonly contactGround: ContactGround };

export function groundFromSetting(take: Take, value: number | undefined): Face<OpenGround> {
  return groundFrom(take, onStep(imaginedLand, value));
}

export function groundFrom(take: Take, field: number): Face<OpenGround> {
  return { async of(asked: PlaceAsked): Promise<Answer<OpenGround>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a body with ground' });
    const { galaxy, star, body } = parts.value;
    const address = placeKey({ galaxy, star, body }), place = { ...asked, address };
    const crust = await atPlace(take, 'crust', place);
    if (!crust.ok) return crust;
    if (!crust.value.surface) return failed({ kind: 'part-not-in-yet', what: 'ground recipe and radius from the crust' });
    const { land: recipe, radiusM, weathering } = crust.value.surface;
    const land = { ...recipe, ...recipe.planet && liftOf(recipe.planet, field) };
    const changes = await atPlace(take, 'changes', place);
    if (!changes.ok) return changes;
    const minerals = await atPlace(take, 'minerals', place);
    if (!minerals.ok) return minerals;
    const water = await atPlace(take, 'waters', place);
    const climate = await atPlace(take, 'climate', place);
    const origin = { body, frame: address, gravity: land.gravity, seed: land.seed, radiusM, land };
    const terrain = world({ ...land, edits: undefined }, radiusM);
    const edits = savedHeightM(changes.value, asked.moment);
    terrain.changeM = edits;
    const skinsAt = weatheringOf({ ...terrain, skins: undefined }, weathering, minerals.value, climate, water);
    const passagesNear = openings({ ...terrain, skins: undefined }, minerals.value, water, climate);
    const tile = parts.value.ground;
    if (tile) {
      const { mid, reach } = patchOf(radiusM, tile.face, tile.level, tile.i, tile.j);
      const cellM = texelM(radiusM, tile.level);
      const skins = skinsAt(mid, reach + 2 * cellM, cellM);
      if (!skins.ok) return skins;
      land.skins = terrain.skins = skins.value;
      land.edits = pageEdits(tile, edits);
      const nearby = roofSites(terrain, mid, reach, cellM, passagesNear);
      if (!nearby.ok) return nearby;
      if (nearby.value.length) origin.land = { ...land, passages: nearby.value };
    }
    const { top, bottom } = endsOf(land, radiusM);
    function measure(spot: Spot, traces?: Traces): Answer<ReturnType<typeof elevation> & { direction: Spot['direction'] }> {
      const length = len(spot.direction);
      if (!(length > 0 && Number.isFinite(length) && spot.cellM > 0 && Number.isFinite(spot.cellM))) {
        return failed({ kind: 'outside-law', law: 'ground', says: 'Give a finite direction and positive cell size in metres.' } as const);
      }
      const direction = unit(spot.direction, length);
      const skins = skinsAt(direction, 2 * spot.cellM, spot.cellM);
      return skins.ok
        ? succeeded({ direction, ...elevation({ ...terrain, traces, skins: skins.value }, direction, spot.cellM) })
        : skins;
    }
    return succeeded({
      land, radiusM, passagesNear,
      heightAt(spot) {
        const read = measure(spot);
        return read.ok ? succeeded(read.value.heightM) : read;
      },
      heatAt(spot) {
        const read = crust.value.at(spot);
        return read.ok ? succeeded(read.value.heatWm2) : read;
      },
      at(spot): Answer<GroundPlace> {
        const traces = new Traces(4);
        const read = measure(spot, traces);
        if (!read.ok) return read;
        const { direction, heightM, rise, page } = read.value;
        const material = minerals.value.at({ ...spot, direction, heightM });
        if (!material.ok) return material;
        const cover = coverOf(weathering, material.value, heightM, len(rise));
        if (!cover.ok) return cover;
        const river = terrain.living ? page as IncisedSheet : undefined;
        return succeeded({ heightM, forms: traces.forms, incisionM: river?.incisionM[4], flowM3S: river?.flowM3S[4], normal: unit(sub(direction, rise)), rockId: material.value.rockId, looseM: page.skin ? traces.looseM : get(cover.value.state, 'cover') });
      },
      thingGround: {
        ground: origin,
        metresPerUnit: 1, scene: { time: asked.moment, spheres: [{ land: origin.land, planet: land.planet }] },
      },
      contactGround: {
        relief: {
          radiusM, most: top, least: bottom, top: () => top,
          heights: (face, level, x, y, n) => sheet(terrain, face, level, x, y, n + 1, n + 1).h,
        },
        nearby(atM, radiusM) {
          const passages = passagesNear(atM, radiusM);
          return passages.ok ? succeeded({ groups: [], caves: passages.value.map(hollow) }) : passages;
        },
      },
    });
  } };
}
