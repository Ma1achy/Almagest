import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { stellarSurface } from './surface-reading';

type SurfaceVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function inspectStellarSurface(take: Take, address: string | null, moment: Moment): Promise<Result<unknown, SurfaceVerbFault>> {
  if (!address) return failed({ kind: 'usage', say: 'Give a star address or use go star' });
  const surface = await stellarSurface(take, { address, moment });
  if (!surface.ok) return surface;
  const { activity, pole, radiusM, dipoleT, surfaceSampling } = surface.value;
  return succeeded({
    address, moment, pole, radiusM, dipoleT, activity,
    ...!surfaceSampling && { samples: 'Not in yet: surface and wind samples at a requested size' },
  });
}
