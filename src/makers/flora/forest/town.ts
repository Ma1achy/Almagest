type Code = typeof import('../../alien/ossar/code');
let code: Code | undefined, coming: Promise<void> | undefined;
export const bring = (c: Code): void => { code = c; };
export const townCode = (): Code => { if (!code) throw new Error('The makers of settlements are not here yet'); return code; };
export function townHere(onHere: () => void = () => {}): boolean {
  if (code) return true;
  coming ??= import('../../alien/ossar/code').then(bring).catch((e: unknown) => { coming = undefined; throw e; });
  coming.then(onHere, (e: unknown) => console.error(e)); return false;
}
export const townSoon = async (): Promise<void> => { if (!townHere()) await coming; };
export const ofTown = (maker: string): boolean => maker.startsWith('l-ossar-');
