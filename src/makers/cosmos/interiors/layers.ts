import { crustDepthM } from '../../../core/physics/matter/lid';
import { emptyInventory, inventory, totalMass, type Inventory } from '../../../universe/elements';
import { integrateHydrostaticGrid } from '../../../core/physics/dynamics/hydrostatic';
import type { InsideBodyInput } from './records';
import { surfaceHeat } from './heat';

function normalizedInventory(inv: Inventory, fallback: () => Inventory): Inventory {
  const sum = totalMass(inv);
  if (sum <= 1e-12) return fallback();
  return inventory(e => inv[e] / sum);
}

function defaultCoreInventory(): Inventory {
  const inv = emptyInventory();
  inv.Fe = 0.885;
  inv.Ni = 0.055;
  inv.S = 0.04;
  inv.Si = 0.02;
  return inv;
}

function defaultMantleInventory(): Inventory {
  const inv = emptyInventory();
  inv.O = 0.44;
  inv.Mg = 0.228;
  inv.Si = 0.21;
  inv.Fe = 0.063;
  inv.Ca = 0.025;
  inv.Al = 0.024;
  inv.Na = 0.003;
  inv.Ni = 0.002;
  inv.rest = 0.005;
  return inv;
}

function defaultCrustInventory(): Inventory {
  const inv = emptyInventory();
  inv.O = 0.466;
  inv.Si = 0.277;
  inv.Al = 0.081;
  inv.Fe = 0.05;
  inv.Ca = 0.036;
  inv.Na = 0.028;
  inv.Mg = 0.021;
  inv.rest = 0.041;
  return inv;
}

function defaultWaterInventory(): Inventory {
  const inv = emptyInventory();
  inv.H = 0.1119;
  inv.O = 0.8881;
  return inv;
}

export function rockyLayers(input: InsideBodyInput, surface: ReturnType<typeof surfaceHeat>) {
  const { ironShare, waterShare, meanRadiusM, rCoreShare, rRockTopShare, surfaceFluxWm2, surfaceG } = surface;
  const coreInv = ironShare === 1 ? inventory(e => Number(e === 'Fe')) : input.layerInventories
    ? normalizedInventory(input.layerInventories.core, defaultCoreInventory)
    : defaultCoreInventory();
  const mantleInv = input.layerInventories
    ? normalizedInventory(input.layerInventories.mantle, defaultMantleInventory)
    : defaultMantleInventory();
  const crustInv = input.layerInventories
    ? normalizedInventory(input.layerInventories.crust, defaultCrustInventory)
    : defaultCrustInventory();
  const waterInv = input.layerInventories && totalMass(input.layerInventories.sea) > 0
    ? normalizedInventory(input.layerInventories.sea, defaultWaterInventory)
    : defaultWaterInventory();

  const mantleM = (rRockTopShare - rCoreShare) * meanRadiusM;
  const crustThickM = crustDepthM(waterShare, mantleM, surfaceG, surfaceFluxWm2);
  const rCrustBottomShare = Math.max(rCoreShare + 0.005, rRockTopShare - crustThickM / meanRadiusM);

  const { grid, shape } = integrateHydrostaticGrid({
    massKg: input.massKg,
    meanRadiusM,
    spinPeriodS: input.spinPeriodS,
    surfacePressurePa: input.surfacePressurePa,
    // source: Holsapple 2007 Icarus 187, 500 cohesive rock/ice yield strength ~1e7 Pa
    yieldStrengthPa: 1e7,
    relaxationIterations: 6,
    sampleAt(u) {
      if (u <= rCoreShare && ironShare > 0.005) {
        // source: Dewaele et al. 2006 Phys. Rev. Lett. 97, 215504 hcp-Fe Murnaghan EOS: rho0 = 7950 kg/m3, K0 = 163 GPa, K'0 = 5.38
        return { zeroPressureDensityKgM3: 7950, bulkModulusPa: 1.63e11, polytropicExponent: 5.38, zoneIndex: 0 };
      }
      if (u <= rRockTopShare) {
        // source: PREM / Murnaghan EOS for silicate mantle (rho0 = 3380, K0 = 135 GPa, K'0 = 4.3) and crust (rho0 = 2850, K0 = 75 GPa)
        const isCrust = u > rCrustBottomShare && crustThickM > 0;
        return isCrust
          ? { zeroPressureDensityKgM3: 2850, bulkModulusPa: 7.5e10, polytropicExponent: 4.0, zoneIndex: 2 }
          : { zeroPressureDensityKgM3: 3380, bulkModulusPa: 1.35e11, polytropicExponent: 4.3, zoneIndex: 1 };
      }
      // source: Murnaghan EOS for condensed H2O layers: rho0 = 1020 kg/m3, K0 = 18 GPa, K'0 = 4.5
      return { zeroPressureDensityKgM3: 1020, bulkModulusPa: 1.8e10, polytropicExponent: 4.5, zoneIndex: 3 };
    },
  });

  const coreRadiusM = rCoreShare * meanRadiusM;
  const rockTopM = rRockTopShare * meanRadiusM;
  return { coreInv, mantleInv, crustInv, waterInv, crustThickM, grid, shape, coreRadiusM, rockTopM };
}
