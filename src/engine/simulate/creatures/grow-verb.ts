import { failed, type Result } from '../../../core/result';
import type { GrownBody } from '../../../makers/life/creatures/growth/types';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';

interface Request {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly address: string | null;
  readonly take: Take;
  readonly moment: Moment;
}
type GrowFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
import { atPlace } from '../../run/fields/addressed';

export async function growAt({ args: [, species, id, age, x, y, z, cell], flags, address, take, moment }: Request): Promise<Result<GrownBody, GrowFault>> {
  const where = flags.address ?? address;
  const [individual, ageShare, east, north, up, cellM] = [id, age, x, y, z, cell].map(Number);
  if (!where || !species || !Number.isSafeInteger(individual) || !Number.isFinite(ageShare) ||
      Math.abs(Math.hypot(east!, north!, up!) - 1) > 1e-6 || !Number.isFinite(east! + north! + up!) ||
      !Number.isFinite(cellM) || cellM! <= 0) {
    return failed({ kind: 'usage', say: 'Give a world address, species ID, whole individual number, age share, unit direction and positive cell size in metres.' });
  }
  const bodies = await atPlace(take, 'bodies', { address: where, moment });
  if (!bodies.ok) return bodies;
  return bodies.value.grown({
    species, individual: individual!, ageShare: ageShare!,
    spot: { direction: [east!, north!, up!], cellM: cellM! },
  });
}
