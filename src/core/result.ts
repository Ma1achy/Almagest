export interface Fault { readonly kind: string }
export type Result<T, E extends Fault> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const succeeded = <T>(value: T): { readonly ok: true; readonly value: T } => ({ ok: true, value });
export const failed = <const E extends Fault>(error: E): { readonly ok: false; readonly error: E } => ({ ok: false, error });
export function broken(promise: string, error: (message: string) => Error = Error): never { throw error(`Broken promise: ${promise}`); }
export function unhandled(fault: never): never { return broken(`a fault nobody handles, ${JSON.stringify(fault)}`); }
export function attempt<T, E extends Fault>(call: () => T, fault: (thrown: unknown) => E): Result<T, E> {
  try { return succeeded(call()); } catch (thrown) { return failed(fault(thrown)); }
}
export function* attemptSteps<T, E extends Fault>(work: Generator<void, T>, fault: (thrown: unknown) => E): Generator<void, Result<T, E>> {
  try { return succeeded(yield* work); } catch (thrown) { return failed(fault(thrown)); }
}
export async function attemptAsync<T, E extends Fault>(call: () => Promise<T>, fault: (thrown: unknown) => E): Promise<Result<T, E>> {
  try { return succeeded(await call()); } catch (thrown) { return failed(fault(thrown)); }
}
