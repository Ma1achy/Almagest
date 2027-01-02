import { stellarCell } from '../../../../scene/stellar/cell';
import { agreement } from './agreement';
import { placeKey, placeParts } from '../../../../../../../universe/address/place-key';
import { failed, succeeded, type Result } from '../../../../../../../core/result';
import { nearestRegions, pointPc, type GalaxyVerbAsk, type GalaxyVerbFault } from '../../../../physics/reading';

export async function inspectStars({ take, args, moment }: GalaxyVerbAsk): Promise<Result<unknown, GalaxyVerbFault>> {
  const [action, address, ...values] = args;
  if (!address) return failed({ kind: 'usage', say: 'Give a galaxy or star address.' });
  if (action === 'cell' && values.length === 4) {
    const point = pointPc(values.slice(0, 3));
    if (!point.ok) return point;
    const galaxy = await take('galaxy');
    if (!galaxy.ok) return galaxy;
    const laws = await galaxy.value.of({ address, moment });
    if (!laws.ok) return laws;
    return stellarCell(laws.value, moment, point.value, Number(values[3]));
  }
  const face = await take('star-tree');
  if (!face.ok) return face;
  const tree = await face.value.of({ address, moment });
  if (!tree.ok) return tree;
  const { branches } = tree.value;
  if (!branches) return failed({ kind: 'part-not-in-yet', what: 'stellar branches' });
  if (action === 'block' && values.length === 4) {
    const [level, x, y, z] = values.map(Number);
    const block = branches.block(level!, x!, y!, z!);
    if (!block.ok) return block;
    const { count, massSun, lightLsunR } = block.value;
    return succeeded({ count, massSun, lightLsunR });
  }
  if (action === 'why' && !values.length) return agreement(tree.value, address);
  if (action === 'at' && !values.length) return branches.star(address);
  if (action === 'drifter' && !values.length) return branches.drifter(address);
  if (action === 'sum' && !values.length) {
    const { count, massSun, lightLsunR, cells, clusters } = branches;
    return succeeded({ count, massSun, lightLsunR, cells: cells.length, clusters: clusters.length });
  }
  if ((action === 'near' || action === 'clusters' || action === 'regions') && values.length === 5) {
    const point = pointPc(values.slice(0, 3));
    if (!point.ok) return point;
    const radiusPc = Number(values[3]), most = Number(values[4]);
    if (Number.isFinite(radiusPc) && radiusPc >= 0 && Number.isSafeInteger(most) && most > 0) {
      if (action === 'regions') {
        const regions = branches.regions();
        if (!regions.ok) return regions;
        return succeeded(nearestRegions(regions.value, point.value, radiusPc, most));
      }
      if (action === 'clusters') {
        const parts = placeParts(address);
        if (!parts.ok) return failed({ kind: 'usage', say: 'Give a galaxy address.' });
        const found = nearestRegions(branches.clusters, point.value, radiusPc, most);
        return succeeded(found.map(({ region: group, distancePc }) => ({
          address: group.address, ageGyr: group.ageGyr, kind: group.kind, atPc: group.atPc, distancePc, radiusPc: group.radiusPc, count: group.count,
          massSun: group.massSun, lightLsunR: group.lightLsunR, first: placeKey({ galaxy: parts.value.galaxy, star: group.first }),
        })));
      }
      return succeeded(tree.value.near(point.value, radiusPc, most));
    }
  }
  return failed({ kind: 'usage', say: 'Give a star address, or a galaxy, three coordinates, radius in parsecs and a positive whole count.' });
}
