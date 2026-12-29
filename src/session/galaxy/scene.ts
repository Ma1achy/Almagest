import { TODAY, TODAY_COSMIC_GYR } from '../../universe/time/now';
import { defaultCosmology } from '../../core/physics/cosmology';
import { isCellIndex } from '../../universe/rows';
import { COARSEST } from '../../universe/address/field';
import { DEEPEST } from '../../universe/catalogue/hosts';
import { broken, failed, succeeded, type Result } from '../../core/result';
import { drawnParams } from '../../makers/cosmos/galaxy/catalogue/census-drawn';
import type { Galaxy } from '../../universe/census/galaxy';
import { tierBudgets } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { ObsState } from '../../makers/cosmos/galaxy/obs';
import type { GalaxyAt } from '../../universe/address/index';
import type { Address } from '../../universe/interface';
import { ensureParamDefaults } from '../../engine/render/camera/defaults';

export function tiered(p: ProceduralGalaxyParams, tier: ProceduralGalaxyParams['qualityTier']): ProceduralGalaxyParams {
  const b = tierBudgets(tier), q = ensureParamDefaults(p);
  q.qualityTier = tier; q.nStellar = b.nStellarMacro; q.nDustEmit = q.dust > 0.01 ? b.nDustMacro : 0;
  return q;
}
export const galaxyScene = (g: Galaxy, seed: number, tier: ProceduralGalaxyParams['qualityTier'] = 'desktop_96k', eta = TODAY.eta) => {
  const params = tiered(drawnParams(g, undefined, seed), tier);
  if (eta !== TODAY.eta) {
    const cosmos = defaultCosmology();
    params.stellarTimeMyr = (cosmos.ageGyr(cosmos.redshiftAtEtaMpc(eta)) - TODAY_COSMIC_GYR) * 1000;
    params.catalogueClock = true;
  }
  return params;
};
export function catalogueAddress(key: string): Result<Address, { kind: 'not a galaxy of the catalogue'; key: string }> {
  const n = key.split('/').map(Number);
  if (!n.slice(1, 4).every(isCellIndex) || n.length < 5 || n.length > 9 || !n.every(Number.isSafeInteger) || n[0]! < COARSEST || n[0]! > DEEPEST) return failed({ kind: 'not a galaxy of the catalogue', key });
  return succeeded({ level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) });
}
export function addressOf(key: string): Address {
  const address = catalogueAddress(key);
  if (!address.ok) broken('The stored galaxy key comes from the catalogue: ' + key, RangeError);
  return address.value;
}
export const galaxyOf = (s: { obs: Pick<ObsState, 'universeAt'>; params: Pick<ProceduralGalaxyParams, 'seed'>; activeScenario: { id: string } }): GalaxyAt => s.obs.universeAt ? addressOf(s.obs.universeAt) : { scene: s.activeScenario.id, seed: s.params.seed };
