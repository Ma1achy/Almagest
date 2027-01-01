import { failed, succeeded } from '../../../src/core/result';
import type { Face, FaceFault, FaceName, Faces, Take } from '../../../src/universe/address/faces';

type Gives<F extends FaceName> = Faces[F] extends Face<infer T> ? T : never;
type KeysOf<T> = T extends unknown ? keyof T : never;
type Part<T, K> = T extends unknown ? K extends keyof T ? NonNullable<T[K]> : never : never;
type ValueOf<T> = T extends { readonly ok: true; readonly value: infer V } ? V : never;
// Each word that a stand-in tells has to be one that the face itself tells; what it leaves out it need not name
export type Told<G, T> = [T] extends [never] ? never
  : G extends (...asked: never[]) => infer R ? (...asked: never[]) => Told<R, T extends (...asked: never[]) => infer S ? Awaited<S> : never>
    : G extends Promise<infer R> ? Promise<Told<R, T>>
      : G extends { readonly ok: true; readonly value: infer V } ? { readonly ok: true; readonly value: Told<V, ValueOf<T>> }
        : G extends readonly unknown[] ? G
          : G extends object ? { [K in keyof G]: K extends KeysOf<T> ? Told<G[K], Part<T, K>> : never }
            : G;
type Checked<A> = { [F in keyof A]: F extends FaceName ? A[F] extends (...asked: never[]) => infer R ? (...asked: never[]) => Told<R, Gives<F>> : Told<A[F], Gives<F>> : never };

// A table of stand-ins that a test hands out by itself, each an answer or what makes one
export const inWordsOf = <const A extends { readonly [F in FaceName]?: unknown }>(answers: A & Checked<A>): A => answers;

// The one cast of the stand-ins: what a test leaves out is missing when it is asked for
export const standIns = <const A extends { readonly [F in FaceName]?: unknown }>(answers: A & Checked<A>, missing: (face: FaceName) => FaceFault = face => ({ kind: 'not-in-yet', face, asker: 'a test' })): Take =>
  (async (face: FaceName) => {
    const told = (answers as Partial<Record<FaceName, unknown>>)[face];
    return told === undefined ? failed(missing(face)) : succeeded({ of: async () => succeeded(told) });
  }) as Take;
