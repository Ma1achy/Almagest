import type { Answer } from '../../../../../universe/address/faces';
import { len, sub } from '../../../../../core/math/vec';
import { parsecM } from '../../../../../core/physics/constants';
import { succeeded } from '../../../../../core/result';
import type { FindReading, FindRequest } from '../../../../../universe/address/find';
import type { NebulaKind } from './gives';

export async function findNebulae(ask: FindRequest, kinds: readonly NebulaKind[]): Promise<Answer<FindReading>> {
  const field = await ask.at('nebulae', { address: ask.parts.galaxy, moment: ask.moment });
  if (!field.ok) return field;
  const nearby = field.value.children.filter(child => kinds.includes(child.kind) && len(sub(child.atPc, ask.centrePc)) <= ask.radiusPc)
    .sort((a, b) => len(sub(a.atPc, ask.centrePc)) - len(sub(b.atPc, ask.centrePc)));
  const matches = nearby.slice(0, ask.budget).map(child => ({
    address: child.address, atPc: child.atPc, radiusM: child.radiusPc * parsecM,
    why: child.ageMyr === undefined ? child.form.replaceAll('-', ' ') : `${child.form.replaceAll('-', ' ')}, ${child.ageMyr.toPrecision(3)} million years old.`,
  }));
  return succeeded({ matches, examined: field.value.children.length, truncated: nearby.length > ask.budget });
}
