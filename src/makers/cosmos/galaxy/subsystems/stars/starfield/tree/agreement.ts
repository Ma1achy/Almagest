import { failed, succeeded } from '../../../../../../../core/result';
import type { Answer, PlaceAsked, Take } from '../../../../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../../../../universe/address/place-key';
import type { StarTree, TreeStar } from '../../gives';

export function agreement(tree: StarTree, address: string): Answer<TreeStar> {
  if (!tree.branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });
  const found = tree.branches.star(address);
  if (!found.ok) return found;
  const star = found.value;
  const parts = placeParts(address);
  const matches = tree.near(star.atPc, 0, Infinity).filter(row => row.address === star.address);
  const row = matches[0];
  if (!parts.ok || !parts.value.star || star.address !== placeKey({ galaxy: parts.value.galaxy, star: parts.value.star }) ||
      matches.length !== 1 || !row || row.place.some((n, i) => n !== star.place[i] || n !== parts.value.star![i]) ||
      row.atPc.some((n, i) => n !== star.atPc[i]) || row.massSun !== star.massSun || row.ageGyr !== star.ageGyr ||
      row.lightLsunR !== star.lightLsunR || row.ironDex !== star.ironDex || row.progenitorMassSun !== star.progenitorMassSun) {
    return failed({ kind: 'outside-law', law: 'star-tree', says: 'The address and nearby stars disagree. Read the same catalogue rank in both places.' });
  }
  return succeeded(star);
}

export async function checkStar(asked: PlaceAsked, take: Take) {
  const face = await take('star-tree');
  if (!face.ok) return face;
  const tree = await face.value.of(asked);
  return tree.ok ? agreement(tree.value, asked.address) : tree;
}
