import { atomicMassU as mass, inventory, type Inventory } from '../elements';

// source: Lodders (2003) and Öberg et al. (2011), rounded condensation fronts, from memory
export const freezeK = { rock: 1400, water: 170, co: 20 };
export const waterHydrogen = 2 * mass.H / (2 * mass.H + mass.O);

export function condensation(elements: Inventory) {
  const rock = inventory(() => 0), water = inventory(() => 0), co = inventory(() => 0);
  for (const e of ['Li', 'Na', 'Mg', 'Al', 'Si', 'S', 'Cl', 'Ca', 'Fe', 'Ni'] as const) rock[e] = elements[e];
  // source: MgO, SiO2, CaO, Al2O3, Na2O and Li2O stoichiometry, with metallic Fe and Ni
  const oxygen = rock.Mg / mass.Mg + 2 * rock.Si / mass.Si + rock.Ca / mass.Ca
    + 1.5 * rock.Al / mass.Al + .5 * (rock.Na / mass.Na + rock.Li / mass.Li);
  rock.O = Math.min(elements.O, oxygen * mass.O);
  // source: refractory carbon fraction in Öberg et al. (2011) Table 1, CI N/C mass ratio (Lodders, from memory).
  rock.C = elements.C * .25;
  rock.N = Math.min(elements.N, rock.C * .08);
  const molecules = Math.min((elements.O - rock.O) / mass.O, (elements.C - rock.C) / mass.C);
  co.C = molecules * mass.C;
  co.O = molecules * mass.O;
  water.O = Math.min(Math.max(0, elements.O - rock.O - co.O), elements.H * mass.O / (2 * mass.H));
  water.H = water.O * (2 * mass.H / mass.O);
  return { rock, water, co };
}
