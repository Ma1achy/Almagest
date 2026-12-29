import { positionAt, universeFrame, type FramePosition } from '../../../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { AnswerFault, Take } from '../../../../../universe/address/faces';
import { placeParts } from '../../../../../universe/address/place-key';
import { DAY } from '../../../../../universe/systems/record';
import { nearestSteps, validMoment, type Moment } from '../../../../../universe/time/clock';
import { lightCurve } from './curve';
import type { MicrolensEvent } from './gives';

type SurveyFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
type SurveyReading = { address: string; moment: Moment; until: Moment; events: readonly MicrolensEvent[] }
  | { event: MicrolensEvent; samples: ReturnType<typeof lightCurve> };
interface SurveyRequest {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly take: Take;
  readonly visit?: { camera(): { place?: { at: FramePosition } } };
}
const misused = (say: string): Result<never, SurveyFault> => failed({ kind: 'usage', say });

export async function microlensVerb({ args, flags, moment, take, visit }: SurveyRequest): Promise<Result<SurveyReading, SurveyFault>> {
  const [action, address, ...rest] = args;
  const words = rest.slice(0, 5), origin = flags['lens-origin']?.split(',');
  if ((action !== 'survey' && action !== 'follow') || !address || !placeParts(address).ok || words.length !== 5 ||
    (origin && origin.length !== 3) || [...words, ...(origin ?? [])].some(word => !word.trim() || !Number.isFinite(Number(word)))) {
    return misused('Give a place, three direction components, field in steradians and duration in seconds.');
  }
  const [x, y, z, solidAngleSr, durationS] = words.map(Number);
  const [eyeX, eyeY, eyeZ] = origin?.map(Number) ?? [];
  const from = origin ? positionAt(universeFrame(), [eyeX!, eyeY!, eyeZ!]) : visit?.camera().place?.at;
  if (!from) return misused('Give --lens-origin x,y,z in universe parsecs or open a placed visit.');
  const until = moment + nearestSteps(durationS!);
  if (!validMoment(String(until)) || until <= moment) return misused('Give a positive duration within the universe clock.');
  const face = await take('events');
  if (!face.ok) return face;
  const at = await face.value.of({ address, moment });
  if (!at.ok) return at;
  const found = at.value.lensing(from, [x!, y!, z!], solidAngleSr!, until);
  if (!found.ok) return found;
  if (action === 'survey') return succeeded({ address, moment, until, events: found.value });
  const id = rest[5];
  if (!id) return misused('Give the event ID from this survey.');
  const event = found.value.find(row => row.id === id);
  if (!event) return failed({ kind: 'nothing-there', address, what: `microlensing event ${id}` });
  const crossingS = event.einsteinDays * DAY;
  const dates = [-1, -.5, 0, .5, 1].map(part => event.peak + nearestSteps(part * crossingS));
  if (dates.some(date => !validMoment(String(date)))) return misused('The requested curve extends beyond the universe clock.');
  return succeeded({ event, samples: lightCurve(event, dates) });
}
