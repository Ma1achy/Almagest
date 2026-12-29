import { alphaFePrior, composition, ELEMENTS, MASS } from '../makers/galaxy/physics/abundances';
import meta from '../makers/galaxy/physics/data/element-emissivity.json';
import { oh12 } from '../makers/galaxy/physics/gas/metallicity';
import { PHASE_NH } from '../makers/galaxy/physics/nebular/fields';
import { elementWeights } from '../makers/galaxy/physics/spectrum/element-emissivity';
import { entries, log, missing, share } from './field';
import type { FieldSite } from './field-site';

const names: Record<string, string> = {
  H: 'Hydrogen', He: 'Helium', Li: 'Lithium', Be: 'Beryllium', B: 'Boron', C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', F: 'Fluorine',
  Ne: 'Neon', Na: 'Sodium', Mg: 'Magnesium', Al: 'Aluminium', Si: 'Silicon', P: 'Phosphorus', S: 'Sulphur', Cl: 'Chlorine',
  Ar: 'Argon', K: 'Potassium', Ca: 'Calcium', Sc: 'Scandium', Ti: 'Titanium', V: 'Vanadium', Cr: 'Chromium',
  Mn: 'Manganese', Fe: 'Iron', Co: 'Cobalt', Ni: 'Nickel', Cu: 'Copper', Zn: 'Zinc',
};
const elements = ['H', ...ELEMENTS] as const;
const mix = entries('galaxy', 'disc', 'radial profile', 'one composition', 'oh12 and alphaFePrior → composition → gas and dust');
const ratios = entries('galaxy', 'disc', 'radial profile', 'one spectrum weight row', 'elementWeights, solar ratio to iron, no scene reader');
const oxygen = (s: FieldSite) => {
  const gas = s.disc()!.gas;
  return gas ? oh12(gas.tables.profiles, s.radiusKpc()) : undefined;
};
const phases = { molecular: PHASE_NH[0], cold: PHASE_NH[1], warm: PHASE_NH[2], lifted: PHASE_NH[3] };
const used = new WeakMap<FieldSite, ReturnType<typeof abundances>>();
export function abundances(oh: number) {
  const alpha = alphaFePrior(oh);
  const made = Object.values(phases).map(n => composition(oh, 'cold', n, alpha));
  const total = made[0]!.total;
  // source: abundances.MASS in atomic mass units per H nucleus
  const mass = MASS.H + ELEMENTS.reduce((sum, el) => sum + total[el] * MASS[el], 0);
  return { made, mass, total, weights: elementWeights(made[0]!) };
}
function at(s: FieldSite) {
  const old = used.get(s);
  if (old) return old;
  const oh = oxygen(s);
  if (oh === undefined) return;
  const a = abundances(oh);
  used.set(s, a);
  return a;
}
const inputs = ['galaxy.oh', 'galaxy.alpha'];
export const elementFields = [
  mix('chemistry', 'oh', 'Oxygen on the gas scale', '12 + log₁₀(O/H)', oxygen, ['galaxy.oxygen', 'galaxy.gradient']),
  mix('chemistry', 'alpha', 'Assumed alpha to iron', 'dex', s => {
    const oh = oxygen(s);
    return oh === undefined ? undefined : alphaFePrior(oh);
  }, ['galaxy.oh']),
  ...elements.map(el => mix('chemistry', el, names[el] + ' in gas and dust', 'mass share', s => {
    const a = at(s);
    return a && (el === 'H' ? 1 : a.total[el]) * MASS[el] / a.mass;
  }, inputs, log)),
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
  ...missing('galaxy', 'disc', 'chemistry', 'Iron follows oxygen through a prior', {
    yields: 'Delayed iron and prompt oxygen yields', grainSizes: 'Local grain size distribution', ices: 'Ice species',
  }),
];
