import type { ProceduralGalaxyParams } from '../types';

export function orderedFields<T extends object>(params: T) {
  const keys = Object.keys(params).sort() as (keyof T)[];
  return Object.fromEntries(keys.map(key => [key, params[key]]));
}

export function catalogueKey(params: ProceduralGalaxyParams) {
  const { flows: _flows, jets: _jets, study: _study, ...galaxy } = params;
  return JSON.stringify(orderedFields(galaxy));
}

export const quickGalaxy = (params: ProceduralGalaxyParams): ProceduralGalaxyParams =>
  ({ ...params, enableHiiNebulae: false, smallNebulae: false });
