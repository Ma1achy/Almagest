// source: commit f69cebb74
import { GAS_MAP_PHI, GAS_MAP_R, prepareGasMaps, rasterRows, type GasMaps } from '../../physics/dust/gas/grid/maps';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

export function buildGasMaps(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, nR = GAS_MAP_R, nPhi = GAS_MAP_PHI,
  named = true): GasMaps {
  const { rows, ...header } = prepareGasMaps(gas, ctx, nR, nPhi, named, true);
  return rasterRows(gas, ctx, rows, header, nPhi, true);
}
