import { attemptAsync, broken, succeeded } from '../../../../core/result';
import { unreadable, type Loading } from '../../../../core/loading/held-file';
import { heard, noteFault } from '../../../../core/workers/spawn';

type Code = typeof import('../../alien/ossar/code');
let code: Code | undefined, coming: Loading | undefined;
export const bring = (c: Code): void => { code = c; };
export const townCode = (): Code => code ?? broken('The makers of settlements are not here yet');
async function load() {
  const made = await attemptAsync(() => import('../../alien/ossar/code'), unreadable('settlements', 'program'));
  if (!made.ok) return made;
  bring(made.value);
  return succeeded(undefined);
}
export const townSoon = (): Loading => code ? Promise.resolve(succeeded(undefined)) : coming ??= load().finally(() => { coming = undefined; });
export function townHere(onHere?: () => void): boolean {
  if (code) return true;
  heard(townSoon().then(result => {
    if (result.ok) onHere?.();
    else noteFault('Could not load the makers of settlements', result.error.message);
  }), 'Could not load the makers of settlements');
  return false;
}
export const ofTown = (maker: string): boolean => maker.startsWith('l-ossar-');
