import { len, unit, type Vector3 } from '../../core/math/vec';
import { failed, type Result } from '../../core/result';
import type { AnswerFault, Take } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';
import { atPlace } from '../run/fields/addressed';
import type { SoundSource } from './gives';

interface SourceRequest { readonly args: readonly string[]; readonly take: Take; readonly moment: Moment }
type SourceFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function soundSourceVerb({ args, take, moment }: SourceRequest): Promise<Result<readonly SoundSource[], SourceFault>> {
  const [, address, ...words] = args;
  const [x, y, z, heightM, cellM, areaM2, worldRadiusM, reachM] = words.map(Number);
  const direction: Vector3 = [x!, y!, z!];
  if (!address || words.length !== 8 || words.some(word => !word.trim() || !Number.isFinite(Number(word))) ||
      !len(direction) || !(cellM! > 0 && areaM2! > 0 && worldRadiusM! > 0 && reachM! >= 0)) {
    return failed({ kind: 'usage', say: 'Give a ground address, direction, height and cell size in metres, area in square metres, then body radius and reach in metres.' });
  }
  const opened = await atPlace(take, 'sound', { address, moment });
  if (!opened.ok) return opened;
  return opened.value.sources({ direction: unit(direction), heightM, cellM: cellM!, areaM2, worldRadiusM }, reachM!, 1);
}
