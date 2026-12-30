import { evalMgeSurfaceBrightness, solveSersicMge15 } from '../../subsystems/stars/diffuse/profile';
import { broken } from '../../../../../core/result';
import { absorbedLuminosity } from '../../physics/dust-budget';
import { discAge, stellarBudget } from '../../physics/galaxy-model';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { radialPair } from '../../physics/gas/structure/columns';
import { starAges } from '../../physics/stars/star-ages';
import { AGE_ROWS, AGE_ROW_STEP, lightByAge } from '../../physics/stellar/ages';
import { bolometricUvNirPerLr } from '../../spectrum/emission/stellar-spectra';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';

export function dustHeating(ctx: GalaxyStructureContext, gas: AnalyticDiscGas) {
  const { params } = ctx;
  const luminosity = params.intrinsicLum1e6LsunR;
  const known = starAges(params);
  const table = lightByAge(ctx);
  const annuli = new Float64Array(gas.tables.rings.length);
  const spheroid = solveSersicMge15(params.sersicN, params.bulgeSize, params.coreBreak);
  function layer(column: number | undefined, share: number, logAge: number, metals: number) {
    if (share <= 0) return;
    const bol = luminosity * share * bolometricUvNirPerLr(logAge, metals, 0);
    const weight = (i: number) => (i + .5) * (column === undefined
      ? evalMgeSurfaceBrightness(spheroid, (i + .5) * AGE_ROW_STEP)
      : table[4 * i + column]!);
    let total = 0;
    for (let i = 0; i < AGE_ROWS; i++) total += weight(i);
    if (!(total > 0)) return broken('Supply a radial light profile for each luminous stellar population.');
    for (let i = 0; i < AGE_ROWS; i++) {
      const { a, f } = radialPair(gas.tables, (i + .5) * AGE_ROW_STEP * gas.kpcPerUnit);
      const light = bol * weight(i) / total;
      annuli[a.index]! += (1 - f) * light;
      annuli[a.index + 1]! += f * light;
    }
  }
  if (known) {
    const { share, logAge, metals } = known.spheroid;
    layer(undefined, share, logAge, metals);
    known.layers.forEach((row, i) => layer(i, row.share, row.logAge, row.metals));
  } else {
    const budget = stellarBudget(params);
    const { bulgeLight, bulgeFraction, stellarMass, discML } = budget;
    if (bulgeLight > 0) {
      const age = discAge(stellarMass * bulgeFraction / (luminosity * 1e6 * bulgeLight), 0);
      layer(undefined, bulgeLight, age, 0);
    }
    layer(3, 1 - bulgeLight, discAge(discML, 0), 0);
  }
  return absorbedLuminosity(annuli, gas);
}
