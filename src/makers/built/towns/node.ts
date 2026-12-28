import { broken } from '../../../core/result';

const none = (what: string) => (..._: unknown[]): never => {
  broken(`The old makers' ${what} is not to be had here`);
};

export const existsSync = (_: string): boolean => false;
export function readFileSync(path: string, encoding: string): string;
export function readFileSync(path: string): Uint8Array;
export function readFileSync(_path: string, _encoding?: string): never {
  broken("The old makers' files is not to be had here");
}
export const writeFileSync = (..._: unknown[]): void => {};
export const mkdirSync = (..._: unknown[]): void => {};
export const renameSync = (..._: unknown[]): void => {};
export const unlinkSync = (..._: unknown[]): void => {};
export const openSync = none('files') as (...a: unknown[]) => number;
export const closeSync = (..._: unknown[]): void => {};
export const readdirSync = (..._: unknown[]): string[] => [];
