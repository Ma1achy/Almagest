import { broken, failed, succeeded, type Result } from '../../core/result';
import { numberOf } from '../../names/number';
import type { FactPreview, MissingFact } from '../../session/inquiry/gives';
import type { VerbFault } from '../../session/plug/contract';
import type { PlaceAsked, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { mpcOf } from '../../universe/catalogue';
import { catalogueAddress } from '../../universe/catalogue/address';
import { keyOf } from '../../universe/rows';

export type CatalogueReach = { readonly radiusMpc: number } | { readonly radiusPc: number };
export interface ReadPreviews {
  readonly previews: readonly FactPreview[];
  readonly unavailable: readonly MissingFact[];
}

export async function catalogueNear(take: Take, asked: PlaceAsked, reach: CatalogueReach, most: number): Promise<Result<ReadPreviews, VerbFault>> {
  const parsed = placeParts(asked.address);
  if (!parsed.ok) return failed({ kind: 'usage', say: 'Give a catalogue galaxy for the centre of the search' });
  const address = catalogueAddress(parsed.value.galaxy);
  if (!address.ok) return failed({ kind: 'usage', say: 'Give a catalogue galaxy for the centre of the search' });
  const galaxy = { ...asked, address: keyOf(address.value) };
  if ('radiusPc' in reach) {
    const trees = await take('star-tree');
    if (!trees.ok) return trees;
    const tree = await trees.value.of(galaxy);
    if (!tree.ok) return tree;
    const previews = tree.value.near([0, 0, 0], reach.radiusPc, most).map(star => {
      const number = numberOf({ galaxy: address.value, star: { in: star.place } });
      if (!number) broken('A star returned by the tree has a catalogue number');
      return { address: placeKey({ galaxy: galaxy.address, star: star.place }), name: { name: number, full: number }, tags: ['star'], numbers: [
        { what: 'Mass', value: star.massSun, unit: 'solar masses' }, { what: 'Age', value: star.ageGyr, unit: 'Gyr' },
      ] };
    });
    return succeeded({ previews, unavailable: [] });
  }
  const [webs, ages] = await Promise.all([take('web'), take('ages')]);
  if (!webs.ok) return webs;
  if (!ages.ok) return ages;
  const [web, age] = await Promise.all([webs.value.of(galaxy), ages.value.of(galaxy)]);
  if (!web.ok) return web;
  if (!age.ok) return age;
  const centre = age.value.galaxy?.record?.place;
  if (!centre) return failed({ kind: 'part-not-in-yet', what: 'Galaxy position in the web at this date' });
  const previews = web.value.galaxies(mpcOf(centre), reach.radiusMpc, most).map(found => {
    const number = numberOf({ galaxy: found.address });
    if (!number) broken('A galaxy returned by the web has a catalogue number');
    return { address: placeKey({ galaxy: keyOf(found.address) }), name: { name: number, full: number }, tags: ['galaxy'], numbers: [
      { what: 'Stellar mass', value: found.starMassSun, unit: 'solar masses' }, { what: 'Halo mass', value: found.haloMassSun, unit: 'solar masses' },
    ] };
  });
  return succeeded({ previews, unavailable: [] });
}
