import { failed, succeeded } from '../../../core/result';
import { dirAsked } from '../../../search/place-asked';
import { atPlace } from '../../../engine/run/fields/addressed';
import type { VerbAsk, VerbFault } from '../../plug/contract';
import type { Result } from '../../../core/result';

export async function climateImpactAsked({ address: visited, args, flags, moment, take }: VerbAsk): Promise<Result<unknown, VerbFault>> {
  const address = flags.address ?? visited;
  if (!address) return failed({ kind: 'usage', say: 'Choose a world with --address.' });
  const [action, ...coords] = args;
  if (action === 'towns') return atPlace(take, 'town-impact', { address, moment });
  const direction = dirAsked(coords);
  if (!direction.ok) return direction;
  const cellM = Number(flags.cell);
  if (!(cellM > 0 && Number.isFinite(cellM))) return failed({ kind: 'usage', say: 'Give a positive --cell size in metres.' });
  const spot = { direction: [...direction.value] as [number, number, number], cellM };
  const asked = { address, moment };
  if (action === 'farms') {
    const farmland = await atPlace(take, 'farmland', asked);
    return farmland.ok ? farmland.value.at(spot) : farmland;
  }
  if (action !== 'shade') return failed({ kind: 'usage', say: 'Choose shade, towns or farms.' });
  const baseline = await atPlace(take, 'climate', asked);
  if (!baseline.ok) return baseline;
  const shaded = await atPlace(take, 'worked-climate', asked);
  if (!shaded.ok) return shaded;
  const natural = baseline.value.at(spot);
  if (!natural.ok) return natural;
  const worked = shaded.value.at(spot);
  if (!worked.ok) return worked;
  return succeeded({ natural: natural.value, worked: worked.value,
    annualMeanChangeK: worked.value.annualMeanKelvin - natural.value.annualMeanKelvin });
}

