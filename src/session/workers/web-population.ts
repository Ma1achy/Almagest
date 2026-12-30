import { attemptAsync, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import type { Jobs } from '../../engine/run/jobs/queue';
import type { Now } from '../../universe/time/now';
import type { Stood } from '../../universe/web/stands';
import type { EndlessWeb } from '../web/stream';
import { isUsualWeb } from '../web/recipe';
import { catalogueJobs, type CatalogueAsk } from './catalogue-plan';

export function webPopulation(web: EndlessWeb, catalogue: CatalogueAsk, jobs: Jobs, wake: () => void) {
  let asked: number | undefined;
  let fault: string | undefined;
  return {
    get fault() { return fault; },
    prepare(epoch: Now) {
      if (asked === epoch.eta) return;
      asked = epoch.eta;
      fault = undefined;
      if (isUsualWeb(epoch, catalogue.causes)) {
        web.usePopulation(undefined, epoch);
        return;
      }
      heard(attemptAsync(() => jobs.request<Result<readonly Stood[] | undefined, never>>(
        catalogueJobs, 'population', { ...catalogue, now: epoch }, 'screen'), cause =>
        ({ kind: 'web census', message: 'Could not make the web census. ' + String(cause) } as const)
      ).then(answer => {
        if (asked !== epoch.eta) return;
        if (answer.ok && answer.value.ok) web.usePopulation(answer.value.value, epoch);
        else if (!answer.ok) fault = answer.error.message;
        wake();
      }), 'The web census');
    },
  };
}
