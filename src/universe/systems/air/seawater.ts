import { gasConstantJMolK } from '../../../core/physics/constants';
import * as det from '../../../core/math/det';
import { atomicMassU as mass, totalMass, type Inventory } from '../../elements';
import type { Gases } from './sea';

export interface SeaSolution {
  saltGKg: number;
  pH: number;
  oxygenMgKg: number;
  magnesiumGKg: number;
  sulphateGKg: number;
  calciumGKg: number;
  ironMgKg: number;
  freezesK: number;
}

// source: Millero and others 2008, reference composition of seawater, mass over that of chloride
const MAGNESIUM_BY_CHLORIDE = 1.28372 / 19.35271, SULPHUR_BY_CHLORIDE = 2.71235 / 19.35271 * 32.06 / 96.06;
// source: sulphate is four oxygens to a sulphur; it needs air with oxygen to weather sulphides (Canfield 1998)
const SULPHATE_OXYGEN = 4 * mass.O / mass.S;
// source: UNESCO 1983, freezing point of seawater, linear part, K for a gram of salt a kilogram
const FREEZING_K_BY_SALT = 0.0575;

export function seawater(water: Inventory, rock: Inventory, deep: Inventory, gases: Gases, pressurePa: number,
  temperatureK: number, ageGyr: number) {
  const waterKg = totalMass(water);
  if (!waterKg || !pressurePa) return;
  const sea = { ...water }, crust = { ...rock }, mantle = { ...deep };
  // source: White & Blum weathering activation energy (land/history/laws), chloride residence ~100 Myr
  // (from memory, leaching timescale prior), halite saturation about 0.36 kg/kg water at 25 C.
  const rate = det.exp(-60000 / gasConstantJMolK * (1 / temperatureK - 1 / 283));
  const exposed = -det.expm1(-ageGyr * rate / .1);
  const salt = Math.min(exposed * crust.Na / mass.Na, exposed * crust.Cl / mass.Cl, .36 * waterKg / (mass.Na + mass.Cl));
  for (const e of ['Na', 'Cl'] as const) {
    sea[e] = Math.min(crust[e], salt * mass[e]);
    crust[e] -= sea[e];
  }
  sea.Mg = Math.min(exposed * crust.Mg, MAGNESIUM_BY_CHLORIDE * sea.Cl);
  crust.Mg -= sea.Mg;
  // source: Sander Henry constants at 298 K and temperature slopes (from memory), mol/kg/atm.
  // source: Stumm & Morgan (from memory, dilute calcite equilibrium at 25 C)
  const atm = pressurePa / 101325, inverse = 1 / temperatureK - 1 / 298.15;
  const co2 = .034 * det.exp(2400 * inverse) * (gases.co2 ?? 0) * atm;
  const o2 = .0013 * det.exp(1500 * inverse) * (gases.o2 ?? 0) * atm;
  const maxCa = exposed * crust.Ca * 1000 / (mass.Ca * waterKg);
  const ions = (pH: number) => {
    const h = det.pow10(-pH), bicarbonate = 4.45e-7 * co2 / h, carbonate = 4.69e-11 * bicarbonate / h;
    const calcium = Math.min(maxCa, 3.3e-9 / carbonate);
    return { calcium, carbonate, carbon: co2 + bicarbonate + carbonate, charge: h + 2 * calcium - bicarbonate - 2 * carbonate - 1e-14 / h };
  };
  let lo = 0, hi = 14;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (ions(mid).charge > 0) lo = mid;
    else hi = mid;
  }
  const pH = (lo + hi) / 2, { calcium, carbonate, carbon } = ions(pH);
  sea.Ca = Math.min(crust.Ca, calcium * mass.Ca * waterKg / 1000);
  crust.Ca -= sea.Ca;
  sea.C = Math.min(mantle.C, carbon * mass.C * waterKg / 1000);
  mantle.C -= sea.C;
  // source: siderite, Ksp 10^-10.89 at 25 C (Bruno and others 1992); with oxygen iron falls out as rust
  sea.Fe = o2 > 0 ? 0 : Math.min(exposed * crust.Fe, 1.29e-11 / carbonate * mass.Fe * waterKg / 1000);
  crust.Fe -= sea.Fe;
  const oxygen = Math.min(mantle.O, o2 * 2 * mass.O * waterKg / 1000);
  sea.S = o2 > 0 ? Math.min(exposed * crust.S, SULPHUR_BY_CHLORIDE * sea.Cl, (mantle.O - oxygen) / SULPHATE_OXYGEN) : 0;
  crust.S -= sea.S;
  const bound = Math.min(mantle.O - oxygen, sea.C * 2 * mass.O / mass.C + sea.Ca * mass.O / mass.Ca + sea.S * SULPHATE_OXYGEN);
  sea.O += oxygen + bound;
  mantle.O = (mantle.O - oxygen) - bound;
  const seaKg = totalMass(sea), perKg = (x: number) => 1000 * x / seaKg;
  const saltGKg = perKg(sea.Na + sea.Cl), magnesiumGKg = perKg(sea.Mg), calciumGKg = perKg(sea.Ca), sulphateGKg = perKg(sea.S * (1 + SULPHATE_OXYGEN));
  const solution: SeaSolution = { saltGKg, pH, oxygenMgKg: 1e6 * oxygen / seaKg, magnesiumGKg, sulphateGKg, calciumGKg, ironMgKg: 1e6 * sea.Fe / seaKg,
    freezesK: 273.15 - FREEZING_K_BY_SALT * (saltGKg + magnesiumGKg + calciumGKg + sulphateGKg) };
  return { sea, crust, mantle, solution };
}
