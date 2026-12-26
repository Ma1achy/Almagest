/** What the old makers asked of the machine they ran on. Here there are no files: nothing is kept there, nothing is found. */
const none = (what: string) => (..._: unknown[]): never => { throw new Error(`The old makers' ${what} is not to be had here`); };
export const existsSync = (_: string): boolean => false;
export const readFileSync = none('files') as (...a: unknown[]) => any, writeFileSync = (..._: unknown[]): void => {}, mkdirSync = (..._: unknown[]): void => {}, renameSync = (..._: unknown[]): void => {}, unlinkSync = (..._: unknown[]): void => {};
export const openSync = none('files') as (...a: unknown[]) => number, closeSync = (..._: unknown[]): void => {}, statSync = none('files') as (...a: unknown[]) => any, readdirSync = (..._: unknown[]): string[] => [];
export const execFileSync = none('other programs') as (...a: unknown[]) => any, createHash = none('hashes') as (...a: unknown[]) => any, serialize = none('store') as (...a: unknown[]) => any, deserialize = none('store') as (...a: unknown[]) => any;
export const ENV: Record<string, string | undefined> = {};
