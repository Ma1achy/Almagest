// source: 4 ms page budget, reserving half for the last step and the handoff.
export const SLICE_MS = 2;
export const breath = () => new Promise<void>(go => {
  if (typeof MessageChannel === 'undefined') { setTimeout(go, 0); return; }
  const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); go(); }; port2.postMessage(0);
});
export async function inSlices<T>(work: Generator<void, T>, ms = SLICE_MS): Promise<T> {
  for (;;) {
    const end = performance.now() + ms;
    do { const step = work.next(); if (step.done) return step.value; } while (performance.now() < end);
    await breath();
  }
}
export function atOnce<T>(work: Generator<void, T>): T { for (;;) { const step = work.next(); if (step.done) return step.value; } }
