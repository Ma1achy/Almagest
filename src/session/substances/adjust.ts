import { failed, succeeded, type Result } from '../../core/result';
import type { VerbAsk, VerbFault } from '../plug/contract';
import { patternBody, patternKey, patternValue } from './edits';

export async function adjust({ visit, args, address }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const body = address && patternBody(address);
  if (!body) return failed({ kind: 'usage', say: 'Go to a body to change a material' });
  if (!visit) return failed({ kind: 'part-not-in-yet', what: 'material edits on this visit' });
  const [, design, layer, field, text] = args;
  if (!design || !layer || !field || !text) return failed({ kind: 'usage', say: 'Use stuff set shingle pieces spacingM 0.08' });
  const key = patternKey(design, layer, field);
  const value = patternValue(key, field === 'pattern' ? text : Number(text));
  if (!value.ok) return value;
  const changed = await visit.change(body, '@stuffs.' + key, value.value);
  if (!changed.ok) return changed;
  return succeeded({ address: body, field: '@stuffs.' + key, value: value.value });
}
