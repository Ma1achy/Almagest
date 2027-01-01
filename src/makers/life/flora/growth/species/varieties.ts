import { broken } from '../../../../../core/result';
import type { Species } from '../grow';
import '../flora';
import { BUSHES, SPECIES } from './index';

function variety(name: string, from: string, changes: Partial<Species>): void {
  const base = SPECIES[from] ?? BUSHES[from] ?? broken(`There is no plant '${from}' for '${name}' to come from`);
  if (SPECIES[name]) broken(`The plant '${name}' has two records`);
  SPECIES[name] = { ...base, name, ...changes };
}

variety('hedge-thorn', 'hawthorn', { H: 1.75, R: 1.05, D: .05, base: .02, paint: 'hawthorn' });
variety('hedge-hazel', 'hazel', { H: 1.95, R: 1.15, paint: 'hazel' });
variety('hedge-holly', 'holly', { H: 1.7, R: .9, paint: 'holly' });
variety('date', 'palm', { H: 15, D: .42, niche: { T: 24, dT: 7, wet: .7, dw: .35, shade: .1 } });
variety('low-juniper', 'juniper', { H: 1.0, R: 1.3, D: 0.08, sag: 0.3, angle: [1.45, 0.2] });
variety('oak-of-the-north', 'oak', { H: 17, R: 7.5 });
variety('dwarf-spruce', 'bog-spruce', { H: 6, R: 1.2, niche: { T: -2, dT: 4, wet: 0.55, dw: 0.3, shade: 0.4 } });
variety('thorn-acacia', 'acacia', { H: 4.4, R: 3.0, D: 0.2, niche: { T: 24, dT: 7, wet: 0.17, dw: 0.12, shade: 0.02 } });
variety('young-pine', 'pine', { H: 11, D: 0.24, R: 2.6 });
variety('tall-spruce', 'spruce', { H: 34, D: 0.8, R: 5.6, niche: { T: 9, dT: 5, wet: 0.72, dw: 0.25, shade: 0.75 } });
variety('old-fir', 'fir', { H: 46, D: 1.3, R: 6.8, niche: { T: 9, dT: 5, wet: 0.72, dw: 0.25, shade: 0.9 } });
variety('cloud-laurel', 'laurel-understory', { H: 15, D: 0.55, R: 5.2, lai: 6.5, niche: { T: 15, dT: 5, wet: 0.85, dw: 0.25, shade: 0.7 } });
