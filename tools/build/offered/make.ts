import shots from '../../../src/session/flight/shots.json';
import { jobKey } from '../../../src/engine/run/jobs/queue';
import { textWithArrays } from '../../../src/core/memory/text-arrays';
import { offeredName } from '../../../src/engine/run/memory/offered';
import { starAtAddress, starPath, type StarQuestion } from '../../../src/search/distance/addressed';
import { catalogueJobs } from '../../../src/session/workers/catalogue-plan';
import { catalogueWork } from '../../../src/session/workers/catalogue-work';
import { catalogueCauses } from '../../../src/universe/catalogue/causes';
import { catalogueAddress } from '../../../src/universe/catalogue/address';
import { commonIn } from '../../../src/universe/common';
import { TODAY } from '../../../src/universe/time/now';

interface Shot { readonly seed: number; readonly settings: Record<string, unknown>; readonly address: string | null }

export function offeredStars(): StarQuestion[] {
  const found = new Map<string, StarQuestion>();
  for (const { seed, settings, address } of Object.values(shots as unknown as Record<string, Shot>)) {
    const star = address?.split('>').slice(0, 2).join('>'), question = star && { seed, how: commonIn(settings), address: star, moment: 0n };
    if (question && starPath(question).ok) found.set(jobKey(catalogueJobs, 'star', { question }), question);
  }
  return [...found.values()];
}

export function offered(questions: readonly StarQuestion[]): Record<string, string> {
  const kept: Record<string, string> = {}, { record, star } = catalogueJobs.jobs;
  for (const question of questions) {
    const { seed, how, address } = question, galaxy = catalogueAddress(address.split('>')[0]!), found = starAtAddress(question);
    if (!found.ok || !galaxy.ok) continue;
    kept[offeredName(star.keep, jobKey(catalogueJobs, 'star', { question }))] = textWithArrays(found);
    const ask = { seed, causes: catalogueCauses(how), how, address: galaxy.value, now: { eta: TODAY.eta } }, name = offeredName(record.keep, jobKey(catalogueJobs, 'record', ask));
    kept[name] ??= textWithArrays(catalogueWork.jobs.record.run(ask));
  }
  return kept;
}
