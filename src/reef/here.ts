/** The makers of the living reefs, sent for by the page when one is asked for. Workers and tests bring them along (import of code.ts). */
type Code = typeof import('./code');
let code: Code | undefined, coming: Promise<void> | undefined;
export const bring = (c: Code): void => { code = c; };
export const reefCode = (): Code => { if (!code) throw new Error('The makers of reefs are not here yet'); return code; };
/** Whether they can be asked now; if not they are sent for, and `onHere` is called when they have come. */
export function reefHere(onHere: () => void = () => {}): boolean {
  if (code) return true;
  coming ??= import('./code').then(bring).catch((e: unknown) => { coming = undefined; throw e; });
  coming.then(onHere, (e: unknown) => console.error(e)); return false;
}
export const reefSoon = async (): Promise<void> => { if (!reefHere()) await coming; };
