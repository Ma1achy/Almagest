import { bandByName, FULL_SPECTRUM_BAND } from '../../../core/physics/light/spectrum/bands';
import { failed, succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import { placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import type { BuiltVerbAsk } from '../settlements/asked';
import { answerWords } from '../settlements/face-fault';
import { runSpaceWorksVerb, type SpaceWorksVerbAction } from './verb';
import { observeWorks } from './observe';

const actions: readonly (SpaceWorksVerbAction | 'light' | 'spectrum' | 'shade' | 'terminals' | 'timetable' | 'allotments' | 'flight')[] = ['summary', 'stations', 'apart', 'timeline', 'swarm', 'ground', 'light', 'spectrum', 'shade', 'terminals', 'timetable', 'allotments', 'flight', 'bases', 'audit'];

export async function worksAsked(ask: BuiltVerbAsk): Promise<Answer<unknown>> {
  const [word = 'summary', target] = ask.args;
  const action = actions.find(candidate => candidate === word);
  if (!action) return failed({ kind: 'outside-law', law: 'space works', says: 'Choose a space-works action.' });
  const options = { target, allowImagined: ask.how.imagined > 0 };
  const address = ask.flags.address ?? ask.address;
  if (action === 'bases' || action === 'audit') {
    const answer = runSpaceWorksVerb({ action, ...options }, null, null);
    return answer.ok ? succeeded(answer) : failed({ kind: 'nothing-there', address: target ?? '', what: answer.why.join('. ') });
  }
  if (!address) return failed({ kind: 'outside-law', law: 'space works', says: 'Give a star or body address with --address.' });
  if (action === 'allotments') return atPlace(ask.take, 'enclosure-allotments', { address, moment: ask.moment });
  if (action === 'timetable') {
    const timetable = await atPlace(ask.take, 'space-timetable', { address, moment: ask.moment });
    if (!timetable.ok) return timetable;
    return target ? timetable.value.trip(target) : succeeded(timetable.value.dispatches);
  }
  if (action === 'spectrum') {
    const band = ask.flags.band ? bandByName(ask.flags.band) : succeeded(FULL_SPECTRUM_BAND);
    if (!band.ok) return failed({ kind: 'outside-law', law: 'spectral bands', says: 'Choose a named spectral band.' });
    const light = await atPlace(ask.take, 'worked-light', { address, moment: ask.moment });
    if (!light.ok) return light;
    const emission = light.value.gives(band.value);
    if (!emission.ok) return emission;
    const arriving = light.value.sources(band.value);
    if (!arriving.ok) return arriving;
    return succeeded({ emission: emission.value, arriving: arriving.value });
  }
  if (action === 'light') return observeWorks(ask.take, address, ask.moment, target, ask.flags);
  const found = await atPlace(ask.take, 'works', { address, moment: ask.moment });
  if (!found.ok) return found;
  if (action === 'terminals') return succeeded(found.value.terminals);
  if (action === 'flight') {
    const payloadKg = Number(ask.flags.payload), crew = Number(ask.flags.crew);
    if (!target || !(payloadKg > 0 && Number.isFinite(payloadKg)) || !(Number.isSafeInteger(crew) && crew >= 0)) {
      return failed({ kind: 'outside-law', law: 'ship flight', says: 'Give a destination, a positive --payload in kilograms and a nonnegative --crew count.' });
    }
    return found.value.ship({ from: address, to: target, payloadKg, crew });
  }
  if (action === 'shade') {
    return succeeded({ moment: found.value.moment, worlds: found.value.light.worlds.filter(world => !target || world.bodyId === target) });
  }
  const answer = runSpaceWorksVerb({ action, ...options }, found.value.system, found.value);
  return answer.ok ? succeeded(answer) : failed({ kind: 'nothing-there', address, what: answer.why.join('. ') });
}

export async function worksDoctor({ address, moment }: Pick<BuiltVerbAsk, 'address' | 'moment'>, take?: Take) {
  const of = 'space-works', next = 'space-works summary';
  if (!address || !take) return { of, state: 'late' as const, says: 'Choose a star for space works.', next };
  const found = await atPlace(take, 'works', { address, moment });
  if (!found.ok) return { of, state: 'late' as const, says: answerWords(found.error), next };
  const place = placeParts(address);
  if (place.ok && place.value.body) {
    const timetable = await atPlace(take, 'space-timetable', { address, moment });
    if (!timetable.ok) return { of, state: 'late' as const, says: answerWords(timetable.error), next: 'space-works timetable' };
    const count = timetable.value.dispatches.length;
    return { of, state: 'healthy' as const, says: `${count} dated freight dispatches.`, next: 'space-works timetable' };
  }
  return { of, state: 'healthy' as const, says: 'Dated space works are ready.', next };
}
