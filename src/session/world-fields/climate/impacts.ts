import { failed, succeeded } from '../../../core/result';
import type { WorldEnvironmentImpact } from '../../../makers/built/networks/types';
import type { Answer, Face, PlaceAsked, Take } from '../../../universe/address/faces';

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'town-impact': Face<WorldEnvironmentImpact> }
}

export const townImpactFrom = (take: Take): Face<WorldEnvironmentImpact> => ({
  of: asked => townForcing(take, asked),
});

export async function townForcing(take: Take, asked: PlaceAsked): Promise<Answer<WorldEnvironmentImpact>> {
  const networks = await take('networks');
  if (!networks.ok) return networks;
  const opened = await networks.value.of(asked);
  if (!opened.ok) return opened;
  const infrastructure = opened.value.infrastructure?.('ground');
  if (infrastructure === undefined) return failed({ kind: 'part-not-in-yet', what: 'heat and smoke from ground infrastructure' });
  if (!infrastructure.ok) return infrastructure;
  return succeeded(infrastructure.value.environment);
}

