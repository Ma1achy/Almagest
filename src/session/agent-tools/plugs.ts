import type { Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { listPlugs } from '../plug/register';

export function plugsAsked({ args: [id], how }: VerbAsk): Result<unknown, VerbFault> {
  const list = listPlugs(how), found = id ? list.find(p => p.id === id) : list;
  return found ? { ok: true, value: found }
    : { ok: false, error: { kind: 'usage', say: 'No system ' + id + ' on the plug. It holds ' + list.map(p => p.id).join(', ') } };
}
