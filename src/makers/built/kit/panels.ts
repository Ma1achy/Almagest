import { collectorAreaM2, faceFluxWm2, radiatorAreaM2 } from '../../../core/physics/light/panels';
import { failed, succeeded, type Result } from '../../../core/result';
import type { SpaceWorkFault } from '../space-works/faults';
import { clampRange, type Kelvin, type Kilograms, type Ratio, type SquareMetres, type Watts } from '../space-works/units';

// source: src/makers/built/made/rust/src/base/budget.rs two-sided Stefan-Boltzmann radiator flux 2 * eps * sigma * (Trad^4 - Tsink^4)
export function solveRadiatorBalance(
  totalHeatInW: Watts,
  preferredRadiatorK: Kelvin,
  sinkTempK: Kelvin,
): Result<{ readonly areaM2: SquareMetres; readonly radiatorTempK: Kelvin; readonly heatOutW: Watts }, SpaceWorkFault> {
  if (totalHeatInW < 0 || !Number.isFinite(totalHeatInW)) {
    return failed({ kind: 'invalid-parameter', name: 'totalHeatInW', value: totalHeatInW });
  }
  const radiatorTempK = Math.max(preferredRadiatorK, sinkTempK + 28);
  const twoSidedFluxWm2 = 2 * faceFluxWm2(radiatorTempK, sinkTempK);
  if (twoSidedFluxWm2 <= 0) {
    return failed({ kind: 'sink-too-warm', radiatorK: radiatorTempK, sinkK: sinkTempK });
  }
  const areaM2 = radiatorAreaM2(totalHeatInW, radiatorTempK, sinkTempK);
  const heatOutW = areaM2 * twoSidedFluxWm2;
  return succeeded({ areaM2, radiatorTempK, heatOutW });
}

// source: src/makers/built/made/rust/src/base/budget.rs solar cell sizing with 0.85 eclipse battery efficiency and 0.88 ageing factor
export function solvePowerSupply(
  electricalLoadW: Watts,
  starFluxWm2: number,
  eclipseShare: Ratio,
  cellEfficiency: Ratio,
): {
  readonly useNuclearReactor: boolean;
  readonly collectorAreaM2: SquareMetres;
  readonly powerOutW: Watts;
  readonly reactorMassKg: Kilograms;
  readonly reactorThermalWasteW: Watts;
} {
  const shade = clampRange(eclipseShare, 0, 1);
  const efficiency = clampRange(cellEfficiency, 0.08, 0.6);
  const effectiveCellFluxWm2 = shade === 1 || starFluxWm2 <= 0 ? 0 : 1 / collectorAreaM2(1, starFluxWm2, shade, efficiency);
  if (effectiveCellFluxWm2 < 22) {
    const reactorThermalW = electricalLoadW * 3.0;
    const reactorWasteW = reactorThermalW - electricalLoadW;
    const reactorMassKg = Math.max(180, electricalLoadW / 420);
    return {
      useNuclearReactor: true,
      collectorAreaM2: 0,
      powerOutW: electricalLoadW,
      reactorMassKg,
      reactorThermalWasteW: reactorWasteW,
    };
  }
  const areaM2 = collectorAreaM2(electricalLoadW, starFluxWm2, shade, efficiency);
  return {
    useNuclearReactor: false,
    collectorAreaM2: areaM2,
    powerOutW: electricalLoadW,
    reactorMassKg: 0,
    reactorThermalWasteW: 0,
  };
}
