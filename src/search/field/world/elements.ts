import { elements, type Inventory } from '../../../universe/elements';
import { birthGas } from '../../../makers/cosmos/galaxy/physics/birth-gas';
import { alphaFePrior, composition, ELEMENTS, MASS } from '../../../makers/cosmos/galaxy/physics/abundances';
import meta from '../../../makers/cosmos/galaxy/physics/data/light/element-emissivity.json';
import { oh12 } from '../../../makers/cosmos/galaxy/physics/gas/light/metallicity';
import { PHASE_NH } from '../../../makers/cosmos/galaxy/physics/nebular/regions/fields';
import { elementWeights } from '../../../makers/cosmos/galaxy/physics/spectrum/element-emissivity';
import { entries, log, missing, share } from '../../field.ts';
import type { FieldSite } from '../site';

const names: Record<string, string> = {
  rest: 'Other elements', H: 'Hydrogen', He: 'Helium', Li: 'Lithium', Be: 'Beryllium', B: 'Boron', C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', F: 'Fluorine',
  Ne: 'Neon', Na: 'Sodium', Mg: 'Magnesium', Al: 'Aluminium', Si: 'Silicon', P: 'Phosphorus', S: 'Sulphur', Cl: 'Chlorine',
  Ar: 'Argon', K: 'Potassium', Ca: 'Calcium', Sc: 'Scandium', Ti: 'Titanium', V: 'Vanadium', Cr: 'Chromium',
  Mn: 'Manganese', Fe: 'Iron', Co: 'Cobalt', Ni: 'Nickel', Cu: 'Copper', Zn: 'Zinc',
};
const mix = entries('galaxy', 'disc', 'radial profile', 'one composition', 'Census birth history → mixture → gas, stars and dust');
const ratios = entries('galaxy', 'disc', 'radial profile', 'one spectrum weight row', 'elementWeights, solar ratio to iron, no scene reader');
const oxygen = (s: FieldSite) => {
  const gas = s.disc()!.gas;
  return gas ? oh12(gas.tables.profiles, s.radiusKpc()) : undefined;
};
const phases = { molecular: PHASE_NH[0], cold: PHASE_NH[1], warm: PHASE_NH[2], lifted: PHASE_NH[3] };
const used = new WeakMap<FieldSite, ReturnType<typeof abundances>>();
export function abundances(oh: number, inherited?: Inventory) {
  const alpha = alphaFePrior(oh);
  const made = Object.values(phases).map(n => composition(oh, 'cold', n, alpha, inherited));
  const total = made[0]!.total;
  // source: abundances.MASS in atomic mass units per H nucleus
  const mass = inherited ? MASS.H / inherited.H : MASS.H + ELEMENTS.reduce((sum, el) => sum + total[el] * MASS[el], 0);
  return { made, mass, total, weights: elementWeights(made[0]!, 'total', inherited) };
}
function at(s: FieldSite) {
  const old = used.get(s);
  if (old) return old;
  const oh = oxygen(s);
  if (oh === undefined) return;
  const a = abundances(oh, gasAt(s)?.elements);
  used.set(s, a);
  return a;
}
const gasAt = (s: FieldSite) => {
  const gas = s.disc()!.gas;
  return gas && birthGas(gas.tables.profiles, s.radiusKpc());
};
const inputs = ['galaxy.oh', 'galaxy.yields', 'galaxy.winds'];
export const elementFields = [
  mix('chemistry', 'oh', 'Oxygen on the gas scale', '12 + log₁₀(O/H)', oxygen, ['galaxy.oxygen', 'galaxy.gradient']),
  mix('chemistry', 'yields', 'Type Ia returns per prompt yield', 'solar ratio', s => gasAt(s)?.delayed,
    ['galaxy.rate', 'galaxy.age']),
  mix('chemistry', 'winds', 'Returns from middle mass stars', 'solar ratio', s => gasAt(s)?.winds,
    ['galaxy.rate', 'galaxy.age']),
  mix('chemistry', 'alpha', 'Oxygen relative to iron', 'dex', s => gasAt(s)?.alphaDex, inputs),
  mix('chemistry', 'ironOxygen', 'Iron over oxygen', 'mass ratio', s => {
    const gas = gasAt(s);
    return gas && gas.elements.Fe / gas.elements.O;
  }, ['galaxy.Fe', 'galaxy.O'], null, true),
  ...elements.map(el => mix('chemistry', el, names[el] + ' in gas and dust', 'mass share',
    s => gasAt(s)?.elements[el], inputs, log)),
  ...ELEMENTS.flatMap(el => (['gas', 'solid'] as const).map(part =>
    mix('chemistry', part + el, names[el] + (part === 'gas' ? ' in molecular gas' : ' in molecular cloud dust'),
      'atoms per H', s => at(s)?.made[0]![part][el], inputs, log))),
  ...Object.keys(phases).flatMap((phase, i) => [
    mix('chemistry', phase + 'Dust', 'Dust to gas, ' + phase, 'mass ratio', s => at(s)?.made[i]!.dustToGas, inputs, log),
    mix('chemistry', phase + 'Silicate', 'Silicate dust, ' + phase, 'dust mass share', s => at(s)?.made[i]!.silicate, inputs, share),
    mix('chemistry', phase + 'Carbon', 'Carbon dust, ' + phase, 'dust mass share', s => at(s)?.made[i]!.carbon, inputs, share),
  ]),
  ...meta.elements.flatMap((el, i) => elements.some(e => e === el) ? [] : [
    ratios('chemistry', el, names[el] + ' estimate', 'atoms per H', s => at(s)?.weights[i], inputs, log, true),
  ]),
  ...missing('galaxy', 'disc', 'chemistry', 'No local grain measurements', {
    grainSizes: 'Local grain size distribution', ices: 'Ice species',
  }),
];
