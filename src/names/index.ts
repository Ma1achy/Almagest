import { failed, succeeded, type Result } from '../core/result';
import { placeKey } from '../universe/address/place-key';
import { keyOf } from '../universe/rows';
import { isNumber, readNumber } from './number';

type NumberFault = { readonly kind: 'usage'; readonly say: string };

export function addressed(text: string): Result<string, NumberFault> {
  if (!isNumber(text)) return succeeded(text);
  const found = readNumber(text);
  if ('wrong' in found) return failed({ kind: 'usage', say: found.wrong });
  return succeeded(placeKey({ galaxy: keyOf(found.galaxy), star: found.star, body: found.body }));
}
