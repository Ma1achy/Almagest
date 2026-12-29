import { failed, type Result } from '../../../../core/result';
import { atPlace } from '../../../../engine/run/fields/addressed';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';

export interface LandformsVerbAsk {
  readonly args: readonly string[];
  readonly take: Take;
  readonly moment: Moment;
}
export type LandformsVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function landformsVerb({ args, take, moment }: LandformsVerbAsk): Promise<Result<unknown, LandformsVerbFault>> {
  const [address, ...numbers] = args;
  const [x, y, z, cellM] = numbers.map(Number);
  if (!address || numbers.length !== 4 || numbers.some(n => !n.trim() || !Number.isFinite(Number(n))) ||
      !(cellM! > 0) || !(Math.hypot(x!, y!, z!) > 0))
    return failed({ kind: 'usage', say: 'Give a body address, three direction components and a positive cell size in metres.' });
  const forms = await atPlace(take, 'landforms', { address, moment });
  if (!forms.ok) return forms;
  return forms.value.at({ direction: [x!, y!, z!], cellM: cellM! });
}
