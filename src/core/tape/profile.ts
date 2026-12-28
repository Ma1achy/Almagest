export function profileMs(clock: Pick<Performance, 'now'> = globalThis.performance): number {
  return clock.now();
}
