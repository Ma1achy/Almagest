import { defaultCosmology } from '../../core/physics/cosmology';
import { drawnParams } from '../../makers/cosmos/galaxy/catalogue/census-drawn';
import type { Galaxy } from '../../universe/census/galaxy';
import { tierBudgets } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { ensureParamDefaults } from '../../engine/render/camera/defaults';

export function tiered(p: ProceduralGalaxyParams, tier: ProceduralGalaxyParams['qualityTier']): ProceduralGalaxyParams {
  const b = tierBudgets(tier), q = ensureParamDefaults(p);
  q.qualityTier = tier; q.nStellar = b.nStellarMacro; q.nDustEmit = q.dust > 0.01 ? b.nDustMacro : 0;
  return q;
}
export const galaxyScene = (g: Galaxy, seed: number, tier: ProceduralGalaxyParams['qualityTier'] = 'desktop_96k', eta?: number, law = defaultCosmology()) => {
  const params = tiered(drawnParams(g, undefined, seed), tier);
  if (eta !== undefined && eta !== law.etaNowMpc) {
    params.stellarTimeMyr = (law.ageGyr(law.redshiftAtEtaMpc(eta)) - law.ageGyr(0)) * 1000;
    params.catalogueClock = true;
  }
  return params;
};
