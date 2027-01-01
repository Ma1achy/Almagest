export function atOnce<T>(work: Generator<void, T>): T { for (;;) { const step = work.next(); if (step.done) return step.value; } }

/** The same for work that also waits. */
export async function atTheEnd<T>(work: Generator<unknown, T> | AsyncGenerator<unknown, T>): Promise<T> {
  for (;;) { const step = await work.next(); if (step.done) return step.value; }
}
