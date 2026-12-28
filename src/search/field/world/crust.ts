import { crustOf, nutrients, phases } from '../../../makers/land/terrain-processes/history/crust';
import { elements } from '../../../universe/elements';
import { CLIMATE_SIDE, readAt } from '../../../makers/land/planet-sites/living/globe';
import type { FieldSite } from '../site';
import { entries, log, withScience } from '../../field.ts';

const rock = entries('ground', 'body', 'parent rock', 'one mineral balance', 'crustOf → parentRock and weathered');
const release = entries('ground', 'globe', 'climate grid', 'two climate readings', 'nutrients → relative weathering rate');
function parent(s: FieldSite) {
  const mix = s.mix();
  return mix && !s.planet()?.giant ? crustOf(mix.layers.crust) : undefined;
}
function supply(s: FieldSite) {
  const material = parent(s), living = s.living();
  if (!material || !living) return;
  const read = (values: Float32Array) => readAt(values, CLIMATE_SIDE, s.point.dir!);
  return nutrients(material.shares, read(living.globe.warmth), read(living.globe.rain));
}
export const crustFields = withScience([
  rock('chemistry', 'minerals', 'Rock in identified minerals', 'mass share', s => {
    const material = parent(s);
    return material && 1 - material.unassigned;
  }, ['planet.crust'], log, true),
  ...phases.map(name => rock('chemistry', name, name + ' in parent rock', 'mass share', s => parent(s)?.minerals[name],
    ['planet.crust'], log)),
  ...elements.map(e => rock('chemistry', 'rock' + e, e + ' in parent rock', 'mass share', s => parent(s)?.shares[e],
    ['planet.crust' + e, 'planet.crust'], log)),
  release('chemistry', 'nutrients', 'Calcium release from rock', 'relative rate', s => supply(s)?.calcium,
    ['ground.rockCa', 'planet.warmth', 'planet.rain'], log, true),
  release('chemistry', 'magnesium', 'Magnesium release from rock', 'relative rate', s => supply(s)?.magnesium,
    ['ground.rockMg', 'planet.warmth', 'planet.rain'], log, true),
], { geology: 'minerals halite albite augite forsterite magnetite quartz nutrients magnesium' });
