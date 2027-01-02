import { SCENARIO_BY_ID } from '../../../src/makers/cosmos/galaxy/presets/index';
import { ensureParamDefaults } from '../../../src/engine/render/camera/defaults';

export function galaxyFields() {
  const fields = new Map<string, string>([['pitchOffsetDeg', 'number'], ['unrestricted', 'boolean'], ['gasFraction', 'number'], ['jets', 'number'], ['uneven', 'number'], ['groupMembers', 'number'], ['mType2', 'string']]);
  for (const scenario of SCENARIO_BY_ID.values()) for (const [name, value] of Object.entries(ensureParamDefaults(structuredClone(scenario.params)))) if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') fields.set(name, typeof value);
  for (const name of ['seed', 'qualityTier', 'nStellar', 'nDustEmit']) fields.delete(name);
  return Object.fromEntries(fields);
}
