import shots from '../../../src/session/flight/shots.json';
import { jobKey } from '../../../src/engine/run/jobs/queue';
import { textWithArrays } from '../../../src/core/memory/text-arrays';
import { offeredName } from '../../../src/engine/run/memory/offered';
import { starAtAddress, type StarQuestion } from '../../../src/search/distance/addressed';
import { laidStar, starPath } from '../../../src/search/distance/known';
import { catalogueJobs } from '../../../src/session/workers/catalogue-plan';
import { catalogueWork } from '../../../src/session/workers/catalogue-work';
import { catalogueCauses } from '../../../src/universe/catalogue/causes';
import { catalogueAddress } from '../../../src/universe/catalogue/address';
import { commonIn } from '../../../src/universe/common';
import { TODAY } from '../../../src/universe/time/now';
import { galaxyAsk, galaxyJobs } from '../../../src/engine/render/web/galaxy-work';
import { interstellarJobs } from '../../../src/engine/render/volume/scene/jobs';
import { galaxyRecordOf } from '../../../src/makers/shared/light/resolve';
import { galaxyWorkKey } from '../../../src/session/galaxy/draw';
import { stateAt } from '../../../src/universe/ages/face';
import { keyOf } from '../../../src/universe/catalogue';
import { catalogueOf } from '../../../src/universe/catalogue/shared';
import { broken } from '../../../src/core/result';
import { USUAL_UNIVERSE } from '../../../src/core/random/universe';
import { worldLandAt } from '../../../src/session/deep-field/dated-surface';
import { landWish } from '../../../src/session/deep-field/land-jobs';
import { worldsKnown } from '../../../src/session/expected';
import { facesOfCard } from '../../../src/session/star-systems/births/reader';
import { sayFault } from '../../../src/universe/address/faces';
import { FIRST_LAWS, HOME, HOME_SYSTEM_KEY } from '../../../src/universe/address/home';
import { laidSystem } from '../../../src/universe/systems/laid';

interface Shot { readonly seed: number; readonly settings: Record<string, unknown>; readonly address: string | null }

export function offeredStars(): StarQuestion[] {
  const found = new Map<string, StarQuestion>();
  for (const { seed, settings, address } of Object.values(shots as unknown as Record<string, Shot>)) {
    const star = address?.split('>').slice(0, 2).join('>'), question = star && { seed, how: commonIn(settings), address: star, moment: 0n };
    if (question && starPath(question).ok && !laidStar(question)) found.set(jobKey(catalogueJobs, 'star', { question }), question);
  }
  return [...found.values()];
}

// source: OURS, what every visit without an address asks for first: the record of its galaxy, its light and first stars, and the lands of the worlds that it knows
export async function offeredOpening(): Promise<Record<string, string>> {
  const how = commonIn(FIRST_LAWS), universe = { seed: USUAL_UNIVERSE, how }, take = facesOfCard('deep-field', universe);
  const ask = { seed: USUAL_UNIVERSE, causes: catalogueCauses(how), how, address: HOME, now: { eta: TODAY.eta } }, { record } = catalogueJobs.jobs;
  const kept = { [offeredName(record.keep, jobKey(catalogueJobs, 'record', ask))]: textWithArrays(catalogueWork.jobs.record.run(ask)) };
  const answer = catalogueWork.jobs.record.run(ask), galaxy = keyOf(HOME), dated = stateAt({ sky: catalogueOf(ask.seed, ask.causes), address: HOME, how }, 0n);
  if (!answer.ok || !dated.ok || !dated.value.galaxy?.record) broken('The first galaxy is not made');
  const { first } = galaxyJobs.jobs, { spectrum } = interstellarJobs.jobs, { record: made, params } = answer.value;
  const marks = galaxyAsk(galaxyWorkKey(ask), galaxy, params, made.eta), lit = { address: galaxy, params: galaxyRecordOf(galaxy, dated.value.galaxy.record).galaxyParams! };
  kept[offeredName(first.keep, jobKey(galaxyJobs, 'first', marks))] = textWithArrays(first.run(marks));
  kept[offeredName(spectrum.keep, jobKey(interstellarJobs, 'spectrum', lit))] = textWithArrays(await spectrum.run(lit));
  for (const id of worldsKnown(laidSystem('sol').bodies)) {
    const asked = { address: HOME_SYSTEM_KEY + '>' + id, moment: 0n }, { plan, job, keep, data } = landWish(universe, asked), result = await worldLandAt(take, asked);
    if (!result.ok) broken(`The land of ${id} is not made: ${sayFault(result.error)}`);
    kept[offeredName(keep, jobKey(plan, job, data))] = textWithArrays({ result });
  }
  return kept;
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
