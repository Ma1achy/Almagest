import { atomicMassU as mass, totalMass, type Inventory } from '../elements';
import type { Gases } from './sea-air';

export function seawater(water: Inventory, rock: Inventory, deep: Inventory, gases: Gases, pressurePa: number,
  temperatureK: number, ageGyr: number) {
  const waterKg = totalMass(water);
  if (!waterKg || !pressurePa) return;
  const sea = { ...water }, crust = { ...rock }, mantle = { ...deep };
  // source: White & Blum weathering activation energy (land/history/laws), chloride residence ~100 Myr
  // (from memory, leaching timescale prior), halite saturation about 0.36 kg/kg water at 25 C.
  const rate = Math.exp(-60000 / 8.314462618 * (1 / temperatureK - 1 / 283));
  const exposed = -Math.expm1(-ageGyr * rate / .1);
  const salt = Math.min(exposed * crust.Na / mass.Na, exposed * crust.Cl / mass.Cl, .36 * waterKg / (mass.Na + mass.Cl));
  for (const e of ['Na', 'Cl'] as const) {
    sea[e] = Math.min(crust[e], salt * mass[e]);
    crust[e] -= sea[e];
  }
  // source: Sander Henry constants at 298 K and temperature slopes (from memory), mol/kg/atm.
  // Ideal dilute calcite equilibrium, K1, K2, Kw, Ksp at 25 C (Stumm & Morgan, from memory).
  const atm = pressurePa / 101325, inverse = 1 / temperatureK - 1 / 298.15;
  const co2 = .034 * Math.exp(2400 * inverse) * (gases.co2 ?? 0) * atm;
  const o2 = .0013 * Math.exp(1500 * inverse) * (gases.o2 ?? 0) * atm;
  const maxCa = exposed * crust.Ca * 1000 / (mass.Ca * waterKg);
  const ions = (pH: number) => {
    const h = 10 ** -pH, bicarbonate = 4.45e-7 * co2 / h, carbonate = 4.69e-11 * bicarbonate / h;
    const calcium = Math.min(maxCa, 3.3e-9 / carbonate);
    return { calcium, carbon: co2 + bicarbonate + carbonate, charge: h + 2 * calcium - bicarbonate - 2 * carbonate - 1e-14 / h };
  };
  let lo = 0, hi = 14;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (ions(mid).charge > 0) lo = mid;
    else hi = mid;
  }
  const pH = (lo + hi) / 2, { calcium, carbon } = ions(pH);
  sea.Ca = Math.min(crust.Ca, calcium * mass.Ca * waterKg / 1000);
  crust.Ca -= sea.Ca;
  sea.C = Math.min(mantle.C, carbon * mass.C * waterKg / 1000);
  mantle.C -= sea.C;
  const oxygen = Math.min(mantle.O, o2 * 2 * mass.O * waterKg / 1000);
  const bound = Math.min(mantle.O - oxygen, sea.C * 2 * mass.O / mass.C + sea.Ca * mass.O / mass.Ca);
  sea.O += oxygen + bound;
  mantle.O = (mantle.O - oxygen) - bound;
  const seaKg = totalMass(sea);
  return { sea, crust, mantle, solution: { saltGKg: 1000 * (sea.Na + sea.Cl) / seaKg,
    pH, oxygenMgKg: 1e6 * oxygen / seaKg } };
}
