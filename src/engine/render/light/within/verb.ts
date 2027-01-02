import { len, unit, type Vector3 } from '../../../../core/math/vec';
import { measureSection } from '../../../../core/physics/light/within/profile';
import { PAINT_UM } from '../../../../core/physics/matter/substances/paint';
import { scatteringOf, visibleCoefficients } from '../../../../core/physics/matter/substances/tables/scattering';
import { failed, succeeded, unhandled, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import { atPlace } from '../../../run/fields/addressed';
import { withinViews } from './hit';

interface Inspection {
  readonly args: readonly string[];
  readonly seed: number;
  readonly address: string | null;
  readonly moment: Moment;
  readonly take: Take;
}

type InspectionFault = AnswerFault | { kind: 'usage'; say: string };

export async function inspectWithin(ask: Inspection): Promise<Result<unknown, InspectionFault>> {
  const [action, ...words] = ask.args;
  if (action === 'views') return succeeded({ views: withinViews, units: { diffuse: 'W m^-2 sr^-1', thickness: 'm', radius: 'px' } });
  if (action === 'slab') {
    const thicknessM = Number(words[0]), packets = Number(words[1]), id = words.slice(2).join(' ');
    if (!id || !Number.isFinite(thicknessM) || !(thicknessM > 0) || !Number.isSafeInteger(packets) || packets <= 0) {
      return failed({ kind: 'usage', say: 'Give a positive thickness in metres, packet count and substance.' });
    }
    const catalogue = await atPlace(ask.take, 'substances', { address: WHOLE_UNIVERSE, moment: ask.moment });
    if (!catalogue.ok) return catalogue;
    const stuff = catalogue.value.stuff({ id });
    if (!stuff.ok && stuff.error.kind !== 'nothing-there') return stuff;
    const optics = stuff.ok ? scatteringOf(stuff.value) : visibleCoefficients(id);
    if (!optics.ok) return failed({ kind: 'part-not-in-yet', what: optics.error.what + ' for ' + id });
    const result = measureSection({ layers: [{ ...optics.value, thicknessM }], seed: ask.seed, packets, cosine: 1 });
    if (!result.ok) {
      const error = result.error;
      switch (error.kind) {
        case 'invalid-walk': return failed({ kind: 'outside-law', law: 'light-within', says: error.says });
        case 'unfinished-walk': return failed({ kind: 'outside-law', law: 'light-within',
          says: error.unfinished + ' packets still inside after ' + error.maxEvents + ' events each.' });
        default: return unhandled(error);
      }
    }
    return succeeded({ id, thicknessM, packets, wavelengthUm: PAINT_UM, optics: optics.value, ...result.value });
  }
  const direction = words.slice(0, 3).map(Number) as Vector3;
  const cellM = Number(words[3]);
  const place = placeParts(words[4] ?? ask.address ?? '');
  if (action !== 'why' || !place.ok || !place.value.body || words.length < 4 || words.length > 5 ||
      !(cellM > 0 && Number.isFinite(cellM)) || !direction.every(Number.isFinite) || !len(direction)) {
    return failed({ kind: 'usage', say: 'Use light-within why X Y Z CELL_M ADDRESS with a body direction and a positive cell width.' });
  }
  const address = placeKey(place.value);
  const face = await atPlace(ask.take, 'within', { address, moment: ask.moment });
  if (!face.ok) return face;
  const spot = { direction: unit(direction), cellM };
  const sample = face.value.at(spot);
  if (!sample.ok) return sample;
  const reading = sample.value;
  return succeeded({ address, moment: String(ask.moment), ...spot, wavelengthUm: PAINT_UM, ...reading,
    parts: reading.parts.map(part => ({ ...part, transportPx: part.transportM.map(lengthM => lengthM / cellM) })),
    thicknessM: reading.thicknessM ?? { kind: 'part-not-in-yet', what: 'distance to the opposite face' },
  });
}
