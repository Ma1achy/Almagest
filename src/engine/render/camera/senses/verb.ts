import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { unit } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import type { Sensed } from './gives';
import { atPlace } from '../../../run/fields/addressed';

const MOST_PX = 160, FOV_RAD = Math.PI / 2;
const base64 = (bytes: Uint8ClampedArray) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));

interface SenseRequest { readonly args: readonly string[]; readonly take: Take; readonly moment: Moment }
interface SenseSample { readonly direction: Vec3; readonly hit: Sensed | null }
interface SenseScan { readonly samples: readonly SenseSample[] }
type SenseFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export async function senseVerb({ args, take, moment }: SenseRequest): Promise<Result<Sensed | SenseScan | object | null, SenseFault>> {
  const [sense, address, ...words] = args;
  const [x, y, z, dx, dy, dz, reachM, cellM, heightM] = words.map(Number), picture = words[9] === 'picture';
  const rest = picture ? words.slice(10) : words.slice(9), more = rest.map(Number);
  if ((sense !== 'echo' && sense !== 'laser' && sense !== 'warmth') || !address || words.length < 9 || (picture ? more.length !== 2 || !more.every(n => Number.isSafeInteger(n) && n > 0 && n <= MOST_PX) : more.length % 3 !== 0) ||
      [...words.slice(0, 9), ...rest].some(word => !word.trim() || !Number.isFinite(Number(word)))) {
    return failed<SenseFault>({ kind: 'usage', say: 'Give a sense, a place, three position and direction components, then reach, cell size and height in metres. Extra directions come in groups of three, or say picture WIDTH HEIGHT.' });
  }
  const senses = await atPlace(take, 'senses', { address, moment });
  if (!senses.ok) return senses;
  const originM: Vec3 = [x!, y!, z!], first: Vec3 = [dx!, dy!, dz!];
  if (picture) {
    const made = await senses.value.picture({ fromM: originM, forward: first, up: unit(originM),
      width: more[0]!, height: more[1]!, fovRad: FOV_RAD, reachM: reachM!, cellM: cellM!, heightM: heightM! });
    if (!made.ok) return made;
    const { of, ...told } = made.value;
    return succeeded({ ...told, width: more[0]!, height: more[1]!, rgba: Object.fromEntries(Object.entries(of).map(([name, image]) => [name, base64(image.rgba)])) });
  }
  const range = { reachM: reachM!, cellM: cellM!, heightM: heightM! };
  const read = (direction: Vec3) => senses.value.along(sense, originM, direction, range);
  const initial = await read(first);
  if (!initial.ok || !more.length) return initial;
  const samples: SenseSample[] = [{ direction: first, hit: initial.value }];
  for (let i = 0; !picture && i < more.length; i += 3) {
    const direction: Vec3 = [more[i]!, more[i + 1]!, more[i + 2]!];
    const hit = await read(direction);
    if (!hit.ok) return hit;
    samples.push({ direction, hit: hit.value });
  }
  return succeeded({ samples });
}
