import * as det from '../../../core/math/det';
import { atomicMassU as atom, emptyInventory, totalMass } from '../../elements';
import type { Gathered } from './gather';
import { molecularIce } from '../discs/grains';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { EARTH_KG, EARTH_M } from '../record';
import { freezeK } from './condensation';

// source: Goldschmidt affinities, rounded terrestrial metal fractions and crustal enrichment
// (McDonough, from memory). Mobile chloride ~1% of bulk, ocean vs chondrites, model prior.
const surface = { Cl: .01, Na: .06, Li: .06, Al: .02, Ca: .01, Si: .006, Fe: .004, Mg: .001 } as const;
const mobile = Object.keys(surface) as (keyof typeof surface)[];

// source: Wang et al. (2019) empirical rocky depletion trend f = (Tc / 1391 K)^3.676,
// Lodders (2003) Na condensation at 958 K, from memory. Transfer to melted bodies is a prior.
const retainedSodium = det.pow(958 / 1391, 3.676);

// source: Fe–FeS eutectic ~31 wt% S at low pressure, terrestrial core ~1.9% (McDonough
// 2003, from memory). Empirical inverse concentration linear in hydrostatic pressure GM²/R⁴.
function coreSulphur(massEarth: number, radiusEarth: number) {
  const pressureRatio = (massEarth * massEarth) / det.whole(radiusEarth, 4);
  return 1 / (1 / .31 + pressureRatio * (1 / .019 - 1 / .31));
}

export function partition(sample: Gathered, massEarth: number, radiusEarth: number, bareK: number) {
  const { grains, disc, formedAu, delivered, solids, ice } = sample;
  const mantle = { ...grains };
  const released = emptyInventory();
  const cold = molecularIce(disc, formedAu, delivered, bareK);
  for (const e of ['C', 'N', 'O', 'H'] as const) {
    released[e] = Math.min(mantle[e], (ice[e] - cold[e]) / solids);
    mantle[e] -= released[e];
  }

  const layers = splitRock(mantle, released, cold, solids, sample.water, massEarth, radiusEarth, bareK);
  return { ...layers, co: cold.co / solids };
}

export function splitRock(mantle: ReturnType<typeof emptyInventory>, released: ReturnType<typeof emptyInventory>, cold: ReturnType<typeof molecularIce>,
  solids: number, water: number, massEarth: number, radiusEarth: number, bareK: number) {
  const core = emptyInventory(), crust = emptyInventory();
  // source: uniform sphere binding energy per kg. Basalt heat capacity ~1 kJ/kg/K,
  // fusion ~0.4 MJ/kg. Ice sublimation ~2.8 MJ/kg, steam ~2 kJ/kg/K (from memory).
  const heatJKg = .6 * G * massEarth * EARTH_KG / (radiusEarth * EARTH_M);
  const warmingK = Math.max(0, freezeK.rock - bareK);
  const meltJKg = (1000 * warmingK + 4e5) * (1 - water) + (2000 * warmingK + 2.8e6) * water;
  if (heatJKg >= meltJKg) {
    released.Na = mantle.Na * (1 - retainedSodium);
    mantle.Na -= released.Na;
    core.Fe = .85 * mantle.Fe;
    core.Ni = .95 * mantle.Ni;
    mantle.Fe -= core.Fe;
    mantle.Ni -= core.Ni;
    for (const e of mobile) {
      crust[e] = mantle[e] * surface[e];
      mantle[e] -= crust[e];
    }
    const oxide = crust.Si * 2 / atom.Si + 1.5 * crust.Al / atom.Al + crust.Mg / atom.Mg + crust.Fe / atom.Fe
      + crust.Ca / atom.Ca + .5 * (crust.Na / atom.Na + crust.Li / atom.Li);
    crust.O = Math.min(mantle.O, oxide * atom.O);
    mantle.O -= crust.O;

    const metal = core.Fe + core.Ni, surfaceMass = totalMass(crust);
    const silicate = Math.max(0, totalMass(mantle) - mantle.C - mantle.N - mantle.S
      - water - (cold.H + cold.O) / solids);
    // source: dilute partition by concentration ratio. Equal fractional saturation is a prior.
    // Host capacities (kg/kg) from terrestrial core, mantle and crust estimates, rounded from
    // memory (McDonough 2003, Marty 2012, Rudnick & Gao 2003). C and especially N uncertain.
    function share(e: 'C' | 'N' | 'S', inMetal: number, inSilicate: number, inCrust: number) {
      const available = Math.max(0, mantle[e] - (e === 'S' ? 0 : cold[e] / solids));
      const capacity = metal * inMetal + silicate * inSilicate + surfaceMass * inCrust;
      const fill = capacity ? Math.min(1, available / capacity) : 0;
      core[e] = metal * inMetal * fill;
      crust[e] = surfaceMass * inCrust * fill;
      const surplus = Math.max(0, available - capacity);
      released[e] += surplus;
      mantle[e] = Math.max(0, mantle[e] - core[e] - crust[e] - surplus);
    }
    share('C', .002, 100e-6, .002);
    share('N', 40e-6, 2e-6, 80e-6);
    share('S', coreSulphur(massEarth, radiusEarth), 200e-6, 600e-6);
  } else {
    if (bareK > freezeK.soot) {
      released.C += mantle.C;
      released.N += mantle.N;
      mantle.C = mantle.N = 0;
    }
    if (bareK > freezeK.sulphide) {
      released.S = mantle.S;
      mantle.S = 0;
    }
  }
  return { core, crust, mantle, released };
}
