import { failed, succeeded } from '../../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../../universe/address/faces';
import { placeParts } from '../../../../../universe/address/place-key';
import type { TreeStar } from '../../subsystems/stars/gives';
import type { GasPlace, Nebulae, NebulaNear } from './gives';

export interface NebulaSourceTrace {
  readonly galaxy: string;
  readonly momentTicks: string;
  readonly count: number;
  readonly massSun: number;
  readonly lightLsunR: number;
  readonly front: NebulaNear;
  readonly source: TreeStar;
  readonly widthPc: number;
  readonly surrounding: GasPlace;
  readonly why: string;
}

function strongest(children: readonly NebulaNear[]) {
  let best: NebulaNear | undefined;
  for (const child of children) {
    if (child.source && (!best || child.ionisingPhotonsPerS! > best.ionisingPhotonsPerS!)) best = child;
  }
  return best;
}

export async function traceSource(field: Nebulae, { address, moment }: PlaceAsked, take: Take): Promise<Answer<NebulaSourceTrace>> {
  const parts = placeParts(address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'galaxy or nebula' });
  const galaxy = parts.value.galaxy;
  const front = address === galaxy ? strongest(field.children) : field.children.find(child => child.address === address);
  if (!front) return failed({ kind: 'nothing-there', address, what: 'ionised region' });
  if (!front.source) return failed({ kind: 'part-not-in-yet', what: 'individual light source for ' + front.form });
  const face = await take('star-tree');
  if (!face.ok) return face;
  const tree = await face.value.of({ address: galaxy, moment });
  if (!tree.ok) return tree;
  const { branches } = tree.value;
  if (!branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });
  const star = branches.star(front.source.address);
  if (!star.ok) return star;
  const source = star.value;
  if (source.address !== front.source.address || source.massSun !== front.progenitorMassMsun ||
    source.ageGyr !== front.source.ageGyr || source.atPc.some((x, i) => x !== front.source!.atPc[i])) {
    return failed({ kind: 'outside-law', law: 'nebulae', says: 'Check that the stellar and gas censuses use the same birth and moment.' });
  }
  const surrounding = field.gas(front.atPc, 2 * front.radiusPc);
  if (!surrounding.ok) return surrounding;
  const { count, massSun, lightLsunR } = branches;
  return succeeded({
    galaxy, momentTicks: String(moment), count, massSun, lightLsunR, front, source,
    widthPc: 2 * front.radiusPc, surrounding: surrounding.value,
    why: 'The most massive surviving member supplies ionising light to this front. Its position and age come from the same cluster birth.',
  });
}
