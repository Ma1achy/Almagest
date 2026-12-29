export function deadlineAction(nowMs: () => number) {
  let pending: AbortController | undefined;
  function cancel() {
    pending?.abort();
    pending = undefined;
  }

  function at(dueMs: number, action: () => void) {
    cancel();
    const next = pending = new AbortController();
    function wait(remainingMs: number) {
      const expiry = AbortSignal.timeout(Math.max(0, Math.ceil(remainingMs)));
      expiry.addEventListener('abort', check, { once: true, signal: next.signal });
    }
    function check() {
      const remainingMs = dueMs - nowMs();
      if (remainingMs > 0) { wait(remainingMs); return; }
      pending = undefined;
      action();
    }
    wait(dueMs - nowMs());
  }

  return { at, cancel };
}
