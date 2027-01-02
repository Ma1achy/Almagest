import { failed, succeeded, type Result } from '../../core/result';
import { magneticPicture } from '../../engine/render/deep-field/magnetic-picture';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { addressAsked } from './subject';

export async function magneticAsked(ask: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const address = await addressAsked(ask, ask.args[1], 'body');
  if (!address.ok) return address;
  if (!address.value) return failed({ kind: 'usage', say: 'Choose a body in the visited system' });
  const face = await ask.take('magnetism');
  if (!face.ok) return face;
  const environment = await face.value.of({ address: address.value, moment: ask.moment });
  if (!environment.ok) return environment;
  const { drawing, geometry } = magneticPicture(environment.value);
  return succeeded({ address: address.value, moment: String(ask.moment), drawing, ...Object.hasOwn(ask.flags, 'geometry') && { geometry } });
}
