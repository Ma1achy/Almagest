import { attempt, failed, succeeded, type Result } from '../../core/result';
import { registeredField, type ChangeValue } from '../../names/change/record';
import type { VerbAsk, VerbFault } from '../plug/contract';

function valueOf(raw: string): Result<ChangeValue, VerbFault> {
  if (raw === 'true' || raw === 'false') return succeeded(raw === 'true');
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) {
    const value = Number(raw);
    return Number.isFinite(value) ? succeeded(value) : failed({ kind: 'usage', say: 'Give a finite number' });
  }
  if (!raw.startsWith('"')) return succeeded(raw);
  const read = attempt((): unknown => JSON.parse(raw), () => ({ kind: 'usage' as const, say: 'Quote the text as a JSON string' }));
  if (!read.ok) return read;
  return typeof read.value === 'string' ? succeeded(read.value) : failed({ kind: 'usage', say: 'Give a quoted string' });
}

export async function changeHere({ args, address, visit }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const [field, ...words] = args;
  if (!field || !registeredField(field) || !words.length) return failed({ kind: 'usage', say: 'Give a registered field and a value' });
  if (!visit) return failed({ kind: 'part-not-in-yet', what: 'changing registered fields on this visit' });
  if (!address) return failed({ kind: 'usage', say: 'Go to the place you want to change' });
  const value = valueOf(words.join(' '));
  if (!value.ok) return value;
  const changed = await visit.change(address, field, value.value);
  return changed.ok ? succeeded({ address, field, value: value.value }) : changed;
}
