import { failed, succeeded } from '../../../src/core/result';
import type { Face, FaceFault, FaceName, Faces, PlaceAsked, Take } from '../../../src/universe/address/faces';

type Gives<F extends FaceName> = Faces[F] extends Face<infer T> ? T : never;
type Same<A, B> = (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false;
type KeysOf<T> = T extends unknown ? keyof T : never;
type Part<T, K> = T extends unknown ? K extends keyof T ? NonNullable<T[K]> : never : never;
type ValueOf<T> = T extends { readonly ok: true; readonly value: infer V } ? V : never;
type ItemOf<T> = T extends readonly (infer U)[] ? U : never;
// Each word that a stand-in tells has to be one that the face itself tells; what it leaves out it need not name
export type Told<G, T> = [T] extends [never] ? never
  : unknown extends T ? G
    : Same<G, T> extends true ? G
      : G extends (...asked: never[]) => infer R ? (...asked: never[]) => Told<R, T extends (...asked: never[]) => infer S ? Awaited<S> : never>
        : G extends Promise<infer R> ? Promise<Told<R, T>>
          : G extends { readonly ok: true; readonly value: infer V } ? { readonly ok: true; readonly value: Told<V, ValueOf<T>> }
            : G extends readonly unknown[] ? [ItemOf<T>] extends [never] ? never : { [K in keyof G]: Told<G[K], ItemOf<T>> }
              : G extends object ? { [K in keyof G]: K extends KeysOf<T> ? Told<G[K], Part<T, K>> : never }
                : G;
type CheckedOne<V, F extends FaceName> = V extends undefined ? undefined
  : V extends { readonly of: (asked: PlaceAsked) => Promise<unknown> } ? Told<V, Faces[F]>
    : V extends (...asked: never[]) => infer R ? (...asked: never[]) => Told<R, Gives<F>>
      : Told<V, Gives<F>>;
type Checked<A> = { [F in keyof A]: F extends FaceName ? CheckedOne<A[F], F> : never };

const isFace = (told: unknown): told is { readonly of: (asked: PlaceAsked) => Promise<unknown> } =>
  typeof told === 'object' && told !== null && 'of' in told && typeof told.of === 'function';

// A table of stand-ins that a test hands out by itself, each an answer or what makes one
export const inWordsOf = <const A extends { readonly [F in FaceName]?: unknown }>(answers: A & Checked<A>): A => answers;

// The one cast of the stand-ins: what a test leaves out goes to rest, or is missing when it is asked for
export const standIns = <const A extends { readonly [F in FaceName]?: unknown }>(
  answers: A & Checked<A>,
  missing: (face: FaceName) => FaceFault = face => ({ kind: 'not-in-yet', face, asker: 'a test' }),
  rest?: Take,
): Take =>
  (async (face: FaceName) => {
    if (!Object.hasOwn(answers, face)) return rest ? rest(face) : failed(missing(face));
    const told = (answers as Partial<Record<FaceName, unknown>>)[face];
    if (told === undefined) return failed(missing(face));
    if (isFace(told)) return succeeded(told);
    if (typeof told === 'function') return succeeded({ of: async (asked: PlaceAsked) => succeeded(await told(asked)) });
    return succeeded({ of: async () => succeeded(told) });
  }) as Take;
