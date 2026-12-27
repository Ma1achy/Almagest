import { atomicMassU as mass, emptyInventory, type Inventory } from '../../elements';

// source: Lodders (2003) FeS and rock, Öberg et al. (2011) CO, CO2 and water,
// other ice fronts after Eistrup et al., rounded from memory, pressure dependent.
// Soot destruction at 400–500 K (Li et al. 2021, from memory), midpoint.
export const freezeK = { rock: 1400, sulphide: 700, soot: 450, water: 170, ammonia: 90,
  co2: 70, methane: 30, co: 20, nitrogen: 18 };
export type Condensate = keyof typeof freezeK;
export const condensates = Object.keys(freezeK) as Condensate[];
export const waterHydrogen = 2 * mass.H / (2 * mass.H + mass.O);

export function condensation(elements: Inventory) {
  const rock = emptyInventory(), sulphide = emptyInventory(), soot = emptyInventory(), water = emptyInventory();
  const co = emptyInventory(), co2 = emptyInventory(), methane = emptyInventory(), ammonia = emptyInventory(), nitrogen = emptyInventory();
  for (const e of ['Li', 'Na', 'Mg', 'Al', 'Si', 'Cl', 'Ca', 'Fe', 'Ni'] as const) rock[e] = elements[e];
  // source: MgO, SiO2, CaO, Al2O3, Na2O and Li2O stoichiometry. FeS uses Fe already in rock.
  const oxygen = rock.Mg / mass.Mg + 2 * rock.Si / mass.Si + rock.Ca / mass.Ca
    + 1.5 * rock.Al / mass.Al + .5 * (rock.Na / mass.Na + rock.Li / mass.Li);
  rock.O = Math.min(elements.O, oxygen * mass.O);
  sulphide.S = Math.min(elements.S, rock.Fe * mass.S / mass.Fe);
  // source: CI carbon ~3.5 wt%, nitrogen ~0.25 wt% (Lodders, from memory).
  // Prior: 6% of solar C in surviving organics (~3.5% of dry grains), N/C by mass ~0.07.
  soot.C = elements.C * .06;
  soot.N = Math.min(elements.N, soot.C * .07);
  // source: Öberg et al. (2011) Table 1, 1.5 CO and 0.3 CO2 per 2.4 C by number,
  // from memory. Reduced remainder as CH4, 10% of non-organic N as NH3 are model priors.
  const availableO = elements.O - rock.O;
  co.C = Math.min(elements.C * (1.5 / 2.4), availableO * mass.C / mass.O);
  co.O = Math.min(availableO, co.C * mass.O / mass.C);
  co2.C = Math.min(elements.C * (.3 / 2.4), (availableO - co.O) * mass.C / (2 * mass.O));
  co2.O = Math.min(availableO - co.O, co2.C * (2 * mass.O) / mass.C);
  water.O = Math.min(availableO - co.O - co2.O, elements.H * mass.O / (2 * mass.H));
  water.H = Math.min(elements.H, water.O * (2 * mass.H / mass.O));
  ammonia.N = Math.min(.1 * (elements.N - soot.N), (elements.H - water.H) * mass.N / (3 * mass.H));
  ammonia.H = Math.min(elements.H - water.H, ammonia.N * (3 * mass.H) / mass.N);
  nitrogen.N = elements.N - soot.N - ammonia.N;
  methane.C = Math.min(elements.C - soot.C - co.C - co2.C, (elements.H - water.H - ammonia.H) * mass.C / (4 * mass.H));
  methane.H = methane.C * (4 * mass.H) / mass.C;
  return { rock, sulphide, soot, water, ammonia, co2, methane, co, nitrogen };
}
