import { each } from '../../../../core/math/geometry/components';
import { PAINT_UM } from '../../../../core/physics/matter/substances/paint';
import { STUFF_SUBSTANCES } from '../../../../core/physics/matter/substances/face';
import { scatteringOf } from '../../../../core/physics/matter/substances/tables/scattering';
import { NONE } from '../../../../core/physics/matter/types';
import { byName } from '../../../../core/random/chain';
import { failed, succeeded, unhandled } from '../../../../core/result';
import type { Answer, Face, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import { atPlace } from '../../../run/fields/addressed';
import { channelsOf } from '../../picture/bands';
import type { Component, WithinOf, WithinPoint } from './gives';
import { incoming } from './incoming';

export function withinFace(take: Take, seed: number): Face<WithinOf> {
  return { async of(asked: PlaceAsked): Promise<Answer<WithinOf>> {
    const picture = await atPlace(take, 'picture', asked);
    if (!picture.ok) return picture;
    const map = await picture.value.mapSoon?.();
    if (map && !map.ok) return map;
    const catalogue = await atPlace(take, 'substances', asked);
    if (!catalogue.ok) return catalogue;
    const place = placeParts(asked.address);
    if (!place.ok) return failed({ kind: 'nothing-there', address: asked.address, what: 'surface' });
    const design = picture.value.design;
    const address = design ? WHOLE_UNIVERSE : placeKey({ ...place.value, ground: undefined, thing: undefined });
    const light = await atPlace(take, 'light', { ...asked, address });
    if (!light.ok) return light;
    const sky = design ? light.value.overDesign?.(asked.moment, design) : light.value;
    if (!sky) return failed({ kind: 'part-not-in-yet', what: 'light over the design' });
    const channels = channelsOf({ channels: PAINT_UM.map(um => [[um, 1]]), z: 0 });
    if (!channels.ok) return channels;
    const component = (id: string, share: number): Answer<Component> => {
      const stuff = catalogue.value.stuff({ id });
      if (!stuff.ok) return stuff;
      const numbers = scatteringOf(stuff.value);
      if (!numbers.ok) {
        const error = numbers.error;
        switch (error.kind) {
          case 'missing-optics': return failed({ kind: 'part-not-in-yet', what: error.what + ' for ' + id });
          default: return unhandled(error.kind);
        }
      }
      const optics = numbers.value;
      // source: transport mean free path from reduced scattering and absorption, Jensen et al. (2001).
      const transportM = each(c => 1 / (optics.lossPerM[c]! + optics.scatterPerM[c]! * (1 - optics.asymmetryG)));
      if (!transportM.every(Number.isFinite)) return failed({ kind: 'nothing-there', address: asked.address, what: 'finite transport length for ' + id });
      return succeeded({ id, share, optics, transportM });
    };
    return succeeded({ at(spot: Spot): Answer<WithinPoint> {
      const surface = picture.value.surface(spot);
      if (!surface.ok) return surface;
      const here = surface.value;
      const recipe = here.recipe && (catalogue.value.arrange?.(here.recipe) ?? here.recipe);
      const parts: Component[] = [];
      let film: WithinPoint['film'];
      if (recipe) {
        for (const [slot, row] of recipe.sub.entries()) {
          const share = recipe.share[slot]!;
          if (share <= 0 || row === NONE) continue;
          const substance = STUFF_SUBSTANCES[row];
          if (!substance) return failed({ kind: 'part-not-in-yet', what: 'substance row ' + row });
          const part = component(substance.id, share);
          if (!part.ok) return part;
          parts.push(part.value);
        }
        if (recipe.film !== NONE && recipe.filmUm > 0) {
          const coating = STUFF_SUBSTANCES[recipe.film];
          if (!coating) return failed({ kind: 'part-not-in-yet', what: 'film row ' + recipe.film });
          const part = component(coating.id, 1);
          if (!part.ok) return part;
          film = { ...part.value, thicknessM: recipe.filmUm * 1e-6 };
        }
      } else {
        const part = component(here.stuffId, 1);
        if (!part.ok) return part;
        parts.push(part.value);
      }
      if (!parts.length) return failed({ kind: 'part-not-in-yet', what: 'surface composition' });
      const beam = sky.incident({ ...spot, heightM: here.heightM, horizonSine: here.sky?.horizonSine }, channels.value.bands);
      if (!beam.ok) return beam;
      const thicknessM = recipe && recipe.thickM > 0 ? recipe.thickM : undefined;
      return succeeded({
        material: here.stuffId, normal: here.normal, parts, film, thicknessM,
        seed: byName(seed, 'part', asked.address), incident: incoming(beam.value, here.normal, channels.value),
      });
    } });
  } };
}
