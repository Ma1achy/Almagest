import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import type { Sensed } from './gives';
import { atPlace } from '../../../run/fields/addressed';

interface SenseRequest { readonly args: readonly string[]; readonly take: Take; readonly moment: Moment }
interface SenseSample { readonly direction: Vec3; readonly hit: Sensed | null }
interface SenseScan { readonly samples: readonly SenseSample[] }
type SenseFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function senseVerb({ args, take, moment }: SenseRequest): Promise<Result<Sensed | SenseScan | null, SenseFault>> {
  const [sense, address, ...words] = args;
  const [x, y, z, dx, dy, dz, reachM, cellM, heightM, ...more] = words.map(Number);
  if ((sense !== 'echo' && sense !== 'laser' && sense !== 'warmth') || !address || words.length < 9 || more.length % 3 !== 0 ||
      words.some(word => !word.trim() || !Number.isFinite(Number(word)))) {
    return failed<SenseFault>({ kind: 'usage', say: 'Give a sense, a place, three position and direction components, then reach, cell size and height in metres. Extra directions come in groups of three.' });
  }
  const senses = await atPlace(take, 'senses', { address, moment });
  if (!senses.ok) return senses;
  const originM: Vec3 = [x!, y!, z!], first: Vec3 = [dx!, dy!, dz!];
  const range = { reachM: reachM!, cellM: cellM!, heightM: heightM! };
  const read = (direction: Vec3) => senses.value.along(sense, originM, direction, range);
  const initial = read(first);
  if (!initial.ok || !more.length) return initial;
  const samples: SenseSample[] = [{ direction: first, hit: initial.value }];
  for (let i = 0; i < more.length; i += 3) {
    const direction: Vec3 = [more[i]!, more[i + 1]!, more[i + 2]!];
    const hit = read(direction);
    if (!hit.ok) return hit;
    samples.push({ direction, hit: hit.value });
  }
  return succeeded({ samples });
}
