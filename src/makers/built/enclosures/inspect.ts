import { failed, succeeded, type Result } from '../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import type { Enclosure } from './gives';
import { habitatBases } from '../anywhere/bases';
import { enclosureSheet } from './sheet';
import { compareWalks, walkThrough } from './walk';
import { BREACH_CHANGE, CUT_POWER_W, POWER_CHANGE } from './power';

export async function readEnclosure(take: Take, asked: PlaceAsked): Promise<Answer<Enclosure>> {
  const face = await take('enclosures');
  return face.ok ? face.value.of(asked) : face;
}

interface UsageFault { readonly kind: 'usage'; readonly say: string }

interface EnclosureAsk {
  readonly address: string | null;
  readonly moment: Moment;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly take: Take;
  readonly visit?: { change(address: string, key: string, powerW: number): Promise<Answer<void>> };
}

const usage = (say: string): Result<never, UsageFault> => failed({ kind: 'usage', say });

function sampleSpot({ toward, cell }: EnclosureAsk['flags']): Result<Spot, UsageFault> {
  const parts = toward?.split(',') ?? [];
  if (parts.length !== 3 || parts.some(part => !part.trim()) || !cell) return usage('Give --toward X,Y,Z and --cell in metres');
  return succeeded({ direction: [Number(parts[0]), Number(parts[1]), Number(parts[2])], cellM: Number(cell) });
}

export async function enclosureVerb(ask: EnclosureAsk): Promise<Result<unknown, AnswerFault | UsageFault>> {
  const action = ask.args[0] ?? 'summary';
  if (action === 'bases') return succeeded(habitatBases);
  const address = ask.flags.address ?? ask.address;
  if (!address) return usage('Give an enclosure address or go there first');
  if (action === 'sheet') return enclosureSheet(ask.take, { address, moment: ask.moment });
  const found = await readEnclosure(ask.take, { address, moment: ask.moment });
  if (!found.ok) return found;
  const { at, conditions, walk, downAt, ...summary } = found.value;
  switch (action) {
    case 'summary': return succeeded(summary);
    case 'down': {
      const parts = ask.flags.point?.split(',');
      if (!parts || parts.length !== 3 || parts.some(part => !part.trim())) return usage('Give --point X,Y,Z in metres');
      if (!downAt) return failed({ kind: 'part-not-in-yet', what: 'the gravity field of this enclosure' });
      const down = downAt([Number(parts[0]), Number(parts[1]), Number(parts[2])]);
      return down.ok ? succeeded({ downMS2: down.value }) : down;
    }
    case 'walk':
    case 'proof':
    case 'overlay':
    case 'sample':
    case 'weather': {
      const spot = sampleSpot(ask.flags);
      if (!spot.ok) return spot;
      if (action === 'sample') return at(spot.value);
      if (action === 'weather') return conditions(spot.value);
      const copy = Number(ask.flags.copy ?? 0);
      if (action === 'proof') return compareWalks(ask.take, found.value, spot.value, copy);
      const route = walkThrough(found.value, spot.value, copy);
      if (!route.ok || action === 'walk') return route;
      const { trace, settlement, omegaRadS } = route.value;
      return succeeded({ address, trace, origin: settlement?.location, omegaRadS, gravityMS2: summary.gravityMS2 });
    }
    case 'why': return succeeded({
      address: summary.address,
      moment: summary.moment,
      recipe: summary.recipe,
      shape: summary.shape,
      power: summary.power,
      powerSource: summary.power.withoutPowerS === undefined ? 'Dated work supply' :
        summary.power.breachAt !== undefined && summary.power.breachAt <= ask.moment ? 'Shell breached' :
        summary.power.cutAt === undefined || summary.power.cutAt > ask.moment ? 'Departure' : 'Saved power cut at this address',
      settlement: summary.settlement,
      gravityMS2: summary.gravityMS2,
      airPa: summary.airPa,
    });
    case 'breach': {
      if (!ask.visit) return usage('Open a visit to breach the shell');
      if (!summary.settlement) return failed({ kind: 'part-not-in-yet', what: 'shell damage for this work' });
      if (summary.power.breachAt !== undefined)
        return failed({ kind: 'outside-law', law: 'seal', says: 'This shell already has a saved breach.' });
      const changed = await ask.visit.change(summary.address, BREACH_CHANGE, 0);
      return changed.ok ? succeeded({ address: summary.address, breachAt: ask.moment }) : changed;
    }
    case 'cut': {
      if (!ask.visit) return usage('Open a visit to cut enclosure power');
      if (summary.power.cutAt !== undefined) {
        return failed({ kind: 'outside-law', law: 'enclosure power', says: 'This enclosure already has a saved power cut' });
      }
      if (summary.power.powerW <= 0) {
        return failed({ kind: 'outside-law', law: 'enclosure power', says: 'Choose an enclosure with working power' });
      }
      const changed = await ask.visit.change(summary.address, POWER_CHANGE, CUT_POWER_W);
      if (!changed.ok) return changed;
      return succeeded({ address: summary.address, cutAt: ask.moment, powerW: CUT_POWER_W });
    }
    default: return usage('Choose bases, sheet, summary, sample, weather, down, walk, proof, overlay, why, breach or cut');
  }
}

export async function enclosureDoctor({ address, moment }: Pick<EnclosureAsk, 'address' | 'moment'>, take?: Take) {
  const of = 'Enclosure', next = 'enclosures summary';
  if (!address || !take) return { of, state: 'late' as const, says: 'Choose an enclosure to check.', next };
  const reading = await readEnclosure(take, { address, moment });
  if (!reading.ok) {
    const fault = reading.error;
    if (fault.kind === 'outside-law') return { of, state: 'fails' as const, says: fault.law + '. ' + fault.says, next: 'enclosures sheet' };
    return { of, state: 'late' as const, says: 'what' in fault ? fault.what : fault.kind, next };
  }
  if (!reading.value.working) return { of, state: 'late' as const, says: 'No enclosure services. Inspect the dated supply.', next: 'enclosures why' };
  return { of, state: 'healthy' as const, says: `Enclosed floor ${reading.value.areaM2} m². Supplied power ${reading.value.power.powerW} W.`, next };
}
