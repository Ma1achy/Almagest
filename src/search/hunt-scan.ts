import { succeeded, type Result } from '../core/result';
import { places } from './hunt-places';
import { SEARCH_BATCH } from './find';
import type { HuntRequest, Progress } from './hunt-request';

export function* scan(request: HuntRequest): Generator<Progress, Result<Progress, { kind: 'catalogue'; say: string }>> {
  const { target, first, last, keep } = request;
  const rankedBy = target.kind === 'system' ? target.question.order : target.kind === 'disc' ? 'thickness' :
    target.kind === 'edge' ? 'density difference' : 'absolute change in r-band Suns';
  const progress: Progress = { rankedBy, checked: 0, seedsDone: 0, seeds: last - first + 1, matches: [], found: 0 };
  for (let seed = first; seed <= last; seed++) {
    const candidates = places(request, seed);
    for (;;) {
      const step = candidates.next();
      if (step.done) {
        if (!step.value.ok) return step.value;
        break;
      }
      progress.checked++;
      progress.found += step.value.length;
      if (step.value.length) {
        progress.matches.push(...step.value);
        progress.matches.sort((a, b) => b.score - a.score || a.seed - b.seed || (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
        progress.matches.splice(keep);
      }
      if (target.kind !== 'system' || progress.checked === 1 || progress.checked % SEARCH_BATCH === 0) yield progress;
    }
    progress.seedsDone++;
    if (seed < last) yield progress;
  }
  return succeeded(progress);
}
