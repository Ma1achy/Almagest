import * as det from '../../../core/math/det';
import { atomicMassU as atom, elements, emptyInventory, inventory, totalMass, type Inventory } from '../../elements';
import { gravity, type Body } from '../record';
import { nitrogen, type Gases } from './sea';

// source: dry molecule stoichiometry
export function airMass(gases: Gases): Inventory {
  const { co2 = 0, ch4 = 0, o2 = 0, h2 = 0, he = 0, so2 = 0, ar = 0, co = 0 } = gases;
  const mass = emptyInventory();
  mass.C = atom.C * (co2 + ch4 + co);
  mass.O = atom.O * (2 * (co2 + o2 + so2) + co);
  mass.H = atom.H * (4 * ch4 + 2 * h2);
  mass.N = 2 * atom.N * Math.max(0, nitrogen(gases));
  mass.He = atom.He * he;
  mass.S = atom.S * so2;
  mass.Ar = atom.Ar * ar;
  const total = totalMass(mass);
  return inventory(e => mass[e] / total);
}

function envelopeGas(gas: Inventory): Gases {
  const methane = Math.min(gas.C / atom.C, gas.H / (4 * atom.H));
  const hydrogen = gas.H / (2 * atom.H) - 2 * methane;
  const helium = gas.He / atom.He, n2 = gas.N / (2 * atom.N);
  const total = hydrogen + helium + methane + n2;
  return { h2: hydrogen / total, he: helium / total, ch4: methane / total };
}

// source: stoichiometric outgassing limit. N2 and CO2, or N2 and CH4 below the
// existing cold-world boundary in living/record. Equal release fractions are a model prior.
export function dryGas(bulk: Inventory, temperatureK: number): Gases {
  const cold = temperatureK < 150;
  const carbon = Math.min(bulk.C / atom.C, cold ? bulk.H / (4 * atom.H) : bulk.O / (2 * atom.O));
  const nitrogenMolecules = bulk.N / (2 * atom.N);
  if (!carbon) return {};
  const share = carbon / (carbon + nitrogenMolecules);
  return cold ? { ch4: share } : { co2: share };
}

// source: hydrostatic column mass P/g as a fraction of the mass of the body.
export const columnSharePerPa = (body: Body): number => 4 * Math.PI * det.whole(body.radius, 2) / (gravity(body) * body.mass);

export function atmosphere(body: Body, bulk: Inventory, gas: number, envelope: Inventory, climate?: Gases, measured?: Gases) {
  if (gas > 0) return { air: envelope, pressurePa: measured ? body.air : 0, gases: measured ?? envelopeGas(envelope) };
  const air = emptyInventory();
  let pressurePa = body.air;
  const gases = measured ?? climate ?? dryGas(bulk, body.warmth);
  if (pressurePa > 0) {
    // source: hydrostatic column mass P/g, limited by the mass of each element available
    const perPa = columnSharePerPa(body);
    const unit = airMass(gases);
    for (const e of elements) if (unit[e] > 0) pressurePa = Math.min(pressurePa, bulk[e] / (unit[e] * perPa));
    for (const e of elements) air[e] = Math.min(bulk[e], pressurePa * perPa * unit[e]);
  }
  return { air, pressurePa, gases };
}
