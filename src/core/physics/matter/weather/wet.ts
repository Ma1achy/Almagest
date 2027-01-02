import { succeeded, type Fault, type Result } from '../../../result';

interface Wet<S, R, E extends Fault> { at(spot: S): Result<R, E>; dryAt?(spot: S): boolean }

// source: OURS, whoever wants only to know whether water lies somewhere asks here, and on dry ground no wave, wind or ice is worked out
export function waterOn<S, R extends { readonly surfacePresent: boolean }, E extends Fault>(waters: Wet<S, R, E>, spot: S): Result<R | undefined, E> {
  if (waters.dryAt?.(spot)) return succeeded(undefined);
  const read = waters.at(spot);
  return read.ok && !read.value.surfacePresent ? succeeded(undefined) : read;
}
