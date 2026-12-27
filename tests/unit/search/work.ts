import { onTestFinished, vi } from 'vitest';
import type { SkyFlow } from '../../../src/session/sky/flow';
import { SkyGrid } from '../../../src/universe/sky/grid';

export const stepsPerFrame = 64;

export function searchWork() {
  let reads = 0, steps = 0, added = 0, removed = 0;
  const peak = { step: 0, insert: 0, remove: 0, frame: 0 };
  const change = SkyGrid.prototype.change;
  SkyGrid.prototype.change = function(row, remove) {
    if (remove) removed++;
    else {
      added++;
      const at = row.at;
      Object.defineProperty(row, 'at', { get() { reads++; return at; } });
    }
    change.call(this, row, remove);
  };
  // source: SkyFlow gives a frame half a millisecond. Let it run 64 generator steps.
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => steps * .5 / stepsPerFrame);
  onTestFinished(() => { SkyGrid.prototype.change = change; clock.mockRestore(); });

  function* counted(job: Generator) {
    for (;;) {
      const before = reads, written = added, dropped = removed;
      const next = job.next();
      steps++;
      peak.step = Math.max(peak.step, reads - before);
      peak.insert = Math.max(peak.insert, added - written);
      peak.remove = Math.max(peak.remove, removed - dropped);
      if (next.done) return next.value;
      yield next.value;
    }
  }
  function watch(flow: SkyFlow) {
    const enqueue = flow.enqueue.bind(flow), frame = flow.frame.bind(flow);
    flow.enqueue = (job, owner) => enqueue(counted(job), owner);
    flow.frame = () => {
      const before = steps;
      frame();
      peak.frame = Math.max(peak.frame, steps - before);
      clock.mockClear();
    };
  }
  const peaks = new Map<string, number>();
  function measure<T>(task: string, action: () => T) {
    const before = reads, result = action();
    peaks.set(task, Math.max(peaks.get(task) ?? 0, reads - before));
    return result;
  }
  return { watch, measure, peak, peaks, get added() { return added; }, get removed() { return removed; } };
}
