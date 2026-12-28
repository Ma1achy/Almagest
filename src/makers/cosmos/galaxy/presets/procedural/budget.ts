import { sceneDustBudget } from '../../scene/galaxy-spec';
import { tierBudgets } from '../../subsystems/galaxy-field';
import { sfActivityOf } from '../../scene/stellar/populations';
import { type ProceduralGalaxyParams } from '../../types';
import { type GalaxyEmitOverrides } from './index';

export function emissionBudget(params: ProceduralGalaxyParams, overrides: GalaxyEmitOverrides) {
  const nStarTotal = Math.max(0, Math.round(params.nStellar));
  const exactBudgetMode = overrides.exactBudgetMode ?? nStarTotal <= 1800;
  const usual = exactBudgetMode ? 1 : tierBudgets(undefined).nStellarMacro / tierBudgets(params.qualityTier).nStellarMacro;

  const nDustMaxPool =
    params.enableFractalDust === false || params.dust <= 1e-4
      ? 0
      : (overrides.dustBudget ?? sceneDustBudget(params, exactBudgetMode));

  const nFgActual = Math.max(0, Math.round(params.nFgStars));

  const sfActivity = sfActivityOf(params);
  const gcStrength = params.scaffoldOnly ? 0.0 : Math.max(params.gcSwarm ?? 0, 0.0);
  const agnStrength = params.scaffoldOnly ? 0.0 : Math.max(params.agnStrength ?? 0, 0.0);

  let nDiffPool = 0;
  let nHiiMax = 0;
  let nAgnMax = 0;
  let nGcMax = 0;
  let nObMax = 0;

  if (exactBudgetMode) {
    const rawNHii =
      params.enableHiiNebulae === false || sfActivity <= 1e-4
        ? 0
        : Math.round(nStarTotal * Math.min(0.02 + 0.07 * sfActivity, 0.1));
    const rawNAgn =
      params.enableStarClusters === false || agnStrength <= 1e-4
        ? 0
        : Math.max(4, Math.round(nStarTotal * 0.015 * agnStrength));
    const rawNGc =
      params.enableStarClusters === false || gcStrength <= 1e-4
        ? 0
        : Math.round(nStarTotal * Math.min(0.04 * gcStrength, 0.08));
    const rawNOb =
      params.enableStarClusters === false || sfActivity <= 1e-4
        ? 0
        : Math.round(nStarTotal * Math.min(0.03 + 0.11 * sfActivity, 0.14));
    nHiiMax = rawNHii;
    nAgnMax = rawNAgn;
    nGcMax = rawNGc;
    nObMax = rawNOb;
    nDiffPool =
      params.enableDiffuseStellar === false
        ? 0
        : Math.max(0, nStarTotal - nHiiMax - nAgnMax - nGcMax - nObMax);
  } else {
    nDiffPool = params.enableDiffuseStellar === false ? 0 : nStarTotal;
    const births = Math.min(nStarTotal * usual, Math.max(nStarTotal, tierBudgets(undefined).nStellarMacro));
    nHiiMax = params.enableHiiNebulae === false ? 0 : Math.round(births * 0.095);
    nAgnMax = params.enableStarClusters === false ? 0 : Math.max(24, Math.round(nStarTotal * 0.008));
    nGcMax = params.enableStarClusters === false ? 0 : Math.round(nStarTotal * 0.065);
    nObMax = params.enableStarClusters === false ? 0 : Math.round(births * 0.135);
  }
  return {
    exactBudgetMode, usual, nDustMaxPool, nFgActual, sfActivity, gcStrength, agnStrength,
    nDiffPool, nHiiMax, nAgnMax, nGcMax, nObMax
  };
}
