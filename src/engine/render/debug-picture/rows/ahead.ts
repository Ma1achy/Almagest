export interface Run { readonly from: number; readonly to: number; readonly at: number; readonly buffer: GPUBuffer }
export interface Ahead { readonly runs: readonly Run[]; readonly done: () => void }

export function reviseAhead(old: Ahead | undefined, next: Ahead | undefined, spans: Uint32Array): Ahead | undefined {
  if (!old) return next && { ...next, runs: [...next.runs].sort((a, b) => a.from - b.from) };
  const replaced: { from: number; to: number }[] = [];
  for (let i = 0; i < spans.length; i += 2) replaced.push({ from: spans[i]!, to: spans[i + 1]! });
  replaced.sort((a, b) => a.from - b.from);
  const kept: Run[] = [];
  let first = 0;
  for (const run of old.runs) {
    while (replaced[first] && replaced[first]!.to <= run.from) first++;
    let from = run.from;
    for (let i = first; i < replaced.length && from < run.to; i++) {
      const span = replaced[i]!;
      if (span.from >= run.to) break;
      if (span.from > from) kept.push({ ...run, from, to: span.from, at: run.at + from - run.from });
      from = Math.max(from, span.to);
    }
    if (from < run.to) kept.push({ ...run, from, at: run.at + from - run.from });
  }
  if (!kept.length) {
    old.done();
    return reviseAhead(undefined, next, spans);
  }
  if (!next) return { ...old, runs: kept };
  return {
    runs: [...kept, ...next.runs].sort((a, b) => a.from - b.from),
    done() { old.done(); next.done(); },
  };
}

// source: OURS, what of a run of rows lies beside the table is copied on the chip, and only the rest is written
export function parted(from: number, to: number, runs: readonly Run[], copy: (run: Run) => void, write: (from: number, to: number) => void) {
  let low = 0, high = runs.length;
  while (low < high) { const mid = low + high >> 1; if (runs[mid]!.to > from) high = mid; else low = mid + 1; }
  for (let at = from; at < to;) {
    const run = runs[low++];
    if (!run || run.from >= to) { write(at, to); return; }
    if (run.from > at) write(at, run.from);
    const start = Math.max(at, run.from), end = Math.min(to, run.to);
    if (end > start) copy({ ...run, from: start, to: end, at: run.at + start - run.from });
    at = Math.max(at, end);
  }
}
