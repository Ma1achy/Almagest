import type { Job } from '../../../../../engine/run/jobs/queue';
import { makersFor } from '../../../../../makers/land/planet-sites/made/designed';
import type { PlacedLand } from '../../../../../makers/land/planet-sites/made/placed';

interface OverLand { readonly land?: { readonly place?: PlacedLand } | null }

// source: OURS, the crew waits for a promise of a job, so a hand that has not seen a designed place yet loads its makers first
export function withPlaces<R, M extends object>(job: Job<R, M>): Job<R, M | Promise<M>> {
  const { run, steps } = job, awaited = (asked: R) => makersFor((asked as OverLand | null)?.land);
  return { ...job,
    run: asked => { const coming = awaited(asked); return coming ? coming.then(() => run(asked)) : run(asked); },
    ...steps && { steps: asked => { const coming = awaited(asked); return coming ? (async function* () { await coming; return yield* steps(asked); })() : steps(asked); } },
  };
}
