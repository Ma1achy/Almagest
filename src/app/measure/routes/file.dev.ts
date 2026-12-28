import { attempt, attemptAsync, succeeded } from '../../../core/result';
import { unusable } from '../../../session/agent-tools/answer';
import { downloadBlob } from '../../../ui/picture/download';
import type { PageAsk } from '../../../ui/page/verbs.dev';
import { bench } from './route.dev';

async function chosenFile(name: string) {
  const chosen = await attemptAsync(() => new Promise<File | undefined>(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = () => resolve(input.files?.[0]);
    input.oncancel = () => resolve(undefined);
    input.click();
  }), cause => ({ kind: 'usage', say: 'Could not open a benchmark. ' + String(cause) } as const));
  if (!chosen.ok) return chosen;
  const file = chosen.value;
  if (file?.name !== name) return unusable('Choose the file named ' + name);
  return attemptAsync(() => file.text(), cause => ({ kind: 'usage', say: 'Could not read ' + name + '. ' + String(cause) } as const));
}

export async function benchFile(ask: PageAsk) {
  const { request } = ask, { flags } = request;
  const against = flags.against && !flags.against.startsWith('{') ? await chosenFile(flags.against) : succeeded(flags.against);
  if (!against.ok) return against;
  const [route, ...rows] = request.args;
  const joined = attempt(() => {
    if (!rows.length || !against.value) return request;
    const header = JSON.parse(against.value);
    if (header.rowCount !== rows.length) return request;
    const text = JSON.stringify({ ...header, rows: rows.map(row => JSON.parse(row)) });
    return { ...request, args: [route!], flags: { ...flags, against: text } };
  }, () => ({ kind: 'usage', say: 'Give --against a bench JSON file' } as const));
  if (!joined.ok) return joined;
  const result = await bench({ ...ask, request: rows.length ? joined.value : { ...request, flags: { ...flags, ...against.value && { against: against.value } } } });
  if (!result.ok || !flags.out) return result;
  return attemptAsync(async () => {
    downloadBlob(JSON.stringify(result.value), flags.out!, 'application/json');
    return result.value;
  }, cause => ({ kind: 'usage', say: 'Could not save the benchmark. ' + String(cause) } as const));
}
