import type { SurfaceRecipe } from '../../engine/simulate/matter/patterns';
import { placeParts } from '../../universe/address/place-key';
import { byName } from '../../core/random/chain';
import { failed, succeeded, unhandled } from '../../core/result';
import { STUFF_SUBSTANCES, stuffById, stuffRow } from '../../core/physics/matter/substances/face';
import type { PlaceFacts } from '../../core/physics/matter/types';
import { material } from '../../engine/simulate/matter/endless';
import { solidOf, AS_IT_LIES } from '../../engine/simulate/matter/surface/solid';
import type { Sources } from './deposits';
import type { Answer, PlaceAsked } from '../../universe/address/faces';
import type { GroundSample, Substances } from './gives';

export function substanceId(id: string) {
  if (id === 'halite') return 'salt';
  if (id === 'waterIce') return 'clear ice';
  if (id === 'co2Ice') return 'dry ice';
  return id.replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase());
}

export function groundAt(source: Sources, seed: number, asked: PlaceAsked, arrange: (row: SurfaceRecipe) => SurfaceRecipe): Answer<Substances['at']> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'ground' });
  const localSeed = byName(seed, 'land', asked.address);
  const at: Substances['at'] = (spot): Answer<GroundSample> => {
    const { strata, sky, liquid } = source.samples(spot);
    if (!strata.ok) return strata;
    if (!sky.ok) return sky;
    if (!liquid.ok) return liquid;
    const living = source.life(spot);
    if (!living.ok) return living;
    const { matter, formation, minerals, why } = strata.value;
    const { place, cover } = living.value;
    const conditions = place.dry ?? place.wet ?? place.fresh;
    if (!conditions) return failed({ kind: 'part-not-in-yet', what: 'gravity at the ground' });
    const ground: number[] = [], groundShares: number[] = [];
    const portions = Object.entries(minerals).filter(([, share]) => share > 0);
    portions.sort(([a, x], [b, y]) => y - x || (a < b ? -1 : a > b ? 1 : 0));
    for (const [id, share] of portions) {
      const row = stuffRow(substanceId(id));
      if (row === undefined) return failed({ kind: 'part-not-in-yet', what: 'substance for ' + id });
      ground.push(row);
      groundShares.push(share);
    }
    const { rainMmDay, snowCover, soilWetness } = sky.value;
    const { surfacePresent, iceThicknessM, iceCoverShare } = liquid.value;
    const overWater = iceCoverShare > 0 && iceThicknessM > 0 && liquid.value.liquidRecord?.opticalBase === 'water';
    const waterReturn = overWater ? liquid.value.column?.optics?.deepReflectanceRgb : undefined;
    if (overWater && !waterReturn) return failed({ kind: 'part-not-in-yet', what: 'light from the water column' });
    const kelvin = surfacePresent ? liquid.value.warmthK : sky.value.kelvin;
    const wet = surfacePresent ? Number(liquid.value.liquidRecord?.opticalBase === 'water') : soilWetness;
    const base = stuffRow(matter.base);
    const facts: PlaceFacts = {
      kelvin, rainMm: rainMmDay, gravity: conditions.gravityMS2, ground, groundShares, imagined: false,
      iceThicknessM: iceThicknessM * iceCoverShare, snowCover, wet, roughness: matter.roughness,
      loose: base !== undefined && STUFF_SUBSTANCES[base]!.body.looseHeap, sediment: formation.stratum === 'sediment', grainM: matter.grainM,
    };
    const snow = snowCover > 0 && iceCoverShare === 0;
    const film = snow ? 'fine snow' : matter.coat;
    const share = snow ? snowCover : film === 'snow' ? 0 : matter.coatShare;
    if (share > 0) {
      const found = stuffById(film);
      if (!found.ok) return failed({ kind: 'part-not-in-yet', what: 'ground film ' + film });
      const { row, kind, structure, optics } = found.value;
      const growing = kind === 'plant';
      const amount = growing ? Math.min(share, cover.share) : share;
      if (amount > 0) {
        // source: one scattering optical depth, or one layer of grains, in micrometres
        const scatter = optics.scatterPerM;
        const depthM = scatter?.known && scatter.value > 0 ? 1 / scatter.value : structure.grainM.known ? structure.grainM.value : undefined;
        if (!depthM) return failed({ kind: 'part-not-in-yet', what: 'layer thickness of ' + film });
        facts.deposit = { row, thicknessUm: depthM * 1e6, share: amount, living: growing };
      }
    }
    const made = material(localSeed, facts);
    if (!made.ok) {
      const error = made.error;
      switch (error.kind) {
        case 'no-rock-substances': return failed({ kind: 'nothing-there', address: asked.address, what: 'ground minerals' });
        case 'unknown-ground-substance': return failed({ kind: 'part-not-in-yet', what: 'ground substance row ' + error.row });
        default: return unhandled(error);
      }
    }
    const recipe = arrange(made.value);
    const sound = solidOf(recipe, { ...AS_IT_LIES, wet, frozen: iceCoverShare > 0 });
    return succeeded({ recipe, grainM: matter.grainM, sound, wet, kelvin, waterReturn, age: formation.weathering, why, minerals });
  };
  return succeeded(at);
}
