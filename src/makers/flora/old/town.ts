/** The makers of settlements that one old place stands on (`l-ossar-town`, `l-ossar-hall`): sent for by the page when that place is asked for. Workers and tests bring them along (import of src/makers/alien/ossar-code.ts). */
type Code = typeof import('../../alien/ossar-code');
let code: Code | undefined, coming: Promise<void> | undefined;
export const bring = (c: Code): void => { code = c; };
export const townCode = (): Code => { if (!code) throw new Error('The makers of settlements are not here yet'); return code; };
/** Whether they can be asked now; if not they are sent for, and `onHere` is called when they have come. */
export function townHere(onHere: () => void = () => {}): boolean {
  if (code) return true;
  coming ??= import('../../alien/ossar-code').then(bring).catch((e: unknown) => { coming = undefined; throw e; });
  coming.then(onHere, (e: unknown) => console.error(e)); return false;
}
export const townSoon = async (): Promise<void> => { if (!townHere()) await coming; };
/** Whether a living place, by its maker's name, waits for them. */
export const ofTown = (maker: string): boolean => maker.startsWith('l-ossar-');
