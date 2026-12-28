import { broken } from '../../../../../core/result';
import type { Species } from '../grow';
import '../flora';
import { BUSHES, SPECIES } from './index';

export function variety(name: string, from: string, changes: Partial<Species>): string {
  const base = SPECIES[from] ?? BUSHES[from] ?? broken(`There is no plant '${from}' for '${name}' to come from`);
  if (!SPECIES[name]) SPECIES[name] = { ...base, name, ...changes };
  return name;
}

variety('hedge-thorn', 'hawthorn', { H: 1.75, R: 1.05, D: .05, base: .02, paint: 'hawthorn' });
variety('hedge-hazel', 'hazel', { H: 1.95, R: 1.15, paint: 'hazel' });
variety('hedge-holly', 'holly', { H: 1.7, R: .9, paint: 'holly' });
variety('date', 'palm', { H: 13, D: .42, niche: { T: 24, dT: 7, wet: .7, dw: .35, shade: .1 } });
