import { ageAt, ETA_NOW, zOfEta } from '../../universe/time/cosmology';
import { cellIndex } from '../../universe/rows';
import { COARSEST } from '../../universe/address/field';
import { DEEPEST } from '../../universe/catalogue/hosts';
import { failed, succeeded, type Result } from '../../core/result';
/** A galaxy of the catalogue as the scene one flies in, and where a session is: the same for the page and for the search, which looks into galaxies nobody is in. */
import { drawnParams } from '../../makers/galaxy/catalogue/census-drawn';
import type { Galaxy } from '../../universe/census/galaxy';
import { tierBudgets } from '../../makers/galaxy/subsystems/galaxy-field';
import type { ObsState, ProceduralGalaxyParams } from '../../makers/galaxy/types';
import type { GalaxyAt } from '../../names/place/where';
import type { Address } from '../../universe/interface';
import { ensureParamDefaults } from '../defaults';

export function tiered(p: ProceduralGalaxyParams, tier: ProceduralGalaxyParams['qualityTier']): ProceduralGalaxyParams {
  const b = tierBudgets(tier), q = ensureParamDefaults(p);
  q.qualityTier = tier; q.nStellar = b.nStellarMacro; q.nDustEmit = q.dust > 0.01 ? b.nDustMacro : 0;
  return q;
}
/** `seed`: `drawnSeed` of its address (universe/address/index.ts). */
export const galaxyScene = (g: Galaxy, seed: number, tier: ProceduralGalaxyParams['qualityTier'] = 'desktop_96k', eta = ETA_NOW) => {
  const params = tiered(drawnParams(g, undefined, seed), tier);
  if (eta !== ETA_NOW) params.stellarTimeMyr = (ageAt(zOfEta(eta)) - ageAt(0)) * 1000;
  return params;
};
export function catalogueAddress(key: string): Result<Address, { kind: 'not a galaxy of the catalogue'; key: string }> {
  const n = key.split('/').map(Number);
  if (n.length < 5 || n.length > 9 || !n.every(Number.isSafeInteger) || n[0]! < COARSEST || n[0]! > DEEPEST) return failed({ kind: 'not a galaxy of the catalogue', key });
  n.slice(1, 4).forEach(cellIndex);
  return succeeded({ level: n[0]!, cell: [n[1]!, n[2]!, n[3]!], path: n.slice(4) });
}
export function addressOf(key: string): Address {
  const address = catalogueAddress(key);
  if (!address.ok) throw new RangeError('Not a galaxy');
  return address.value;
}
/** The galaxy a session is in: one of the catalogue, or a scene of the list. */
export const galaxyOf = (s: { obs: Pick<ObsState, 'universeAt'>; params: Pick<ProceduralGalaxyParams, 'seed'>; activeScenario: { id: string } }): GalaxyAt => s.obs.universeAt ? addressOf(s.obs.universeAt) : { scene: s.activeScenario.id, seed: s.params.seed };
