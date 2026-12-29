import { failed, type Result } from '../../../core/result';
import type { MindsSummary } from '../../../makers/life/biospheres/minds';
import type { SpeciesPopulation } from '../../../makers/life/minds/yield';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';

interface Request {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly address: string | null;
  readonly take: Take;
  readonly moment: Moment;
}
type MindFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
import { atPlace } from '../../run/fields/addressed';

export async function mindNumbers({ args: [action, x, y, z, cell, area, species], address, flags, moment, take }: Request): Promise<Result<MindsSummary | readonly SpeciesPopulation[], MindFault>> {
  const where = flags.address ?? address;
  const [east, north, up, cellM, areaM2] = [x, y, z, cell, area].map(Number);
  if (!where || !Number.isFinite(east! + north! + up!) || !Number.isFinite(cellM) || !Number.isFinite(areaM2)) {
    return failed({ kind: 'usage', say: 'Give a world address, a unit direction, cell size in metres and area in square metres.' });
  }
  const minds = await atPlace(take, 'minds', { address: where, moment });
  if (!minds.ok) return minds;
  const spot = { direction: [east!, north!, up!] as [number, number, number], cellM: cellM! };
  if (action !== 'census') return minds.value.numbers?.(spot, areaM2!)
    ?? failed({ kind: 'part-not-in-yet', what: 'animal numbers' });
  if (!species) return failed({ kind: 'usage', say: 'Give a species ID for census.' });
  return minds.value.census?.(spot, areaM2!, species) ?? failed({ kind: 'part-not-in-yet', what: 'animal census' });
}
