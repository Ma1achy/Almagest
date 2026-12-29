import { len, sub } from '../../../core/math/vec';
import { astronomicalUnitM, parsecM } from '../../../core/physics/constants';
import { defaultCosmology } from '../../../core/physics/cosmology';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { succeeded } from '../../../core/result';
import type { StarCell, StarTree } from '../../../makers/cosmos/galaxy/subsystems/stars/gives';
import type { Answer, Take } from '../../../universe/address/faces';
import { spacing, TIDE } from '../../../universe/address/field';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import { SYSTEM_ANCHOR_AU } from '../../star-systems/placement';
import type { Inside, PlaceNode, Region } from '../tree';
import { starNode } from './system';

// source: the star tree lists single stars in a neighbourhood; wider views are drawn from its cells
const SINGLE_STARS_PC = 50;
const MOST_STARS = 200, CELLS_ACROSS = 6;
const metres = ([x, y, z]: Vec3): Vec3 => [x * parsecM, y * parsecM, z * parsecM];

export function galaxyNode(take: Take, moment: Moment, address: PlaceKey, seen: { readonly name: string; readonly atM: Vec3; readonly haloMassSun?: number }): PlaceNode {
  let tree: Promise<Answer<StarTree>> | undefined;
  const stars = (): Promise<Answer<StarTree>> => tree ??= (async () => {
    const face = await take('star-tree');
    return face.ok ? face.value.of({ address, moment }) : face;
  })();
  const star = (key: PlaceKey, atPc: Vec3, massSun: number, light: number): PlaceNode => starNode(take, moment, key, {
    name: `Star of ${massSun.toPrecision(3)} Suns`, atM: metres(atPc), brightness: light, radiusM: 0, reachM: SYSTEM_ANCHOR_AU * astronomicalUnitM,
  });
  const reachM = seen.haloMassSun ? defaultCosmology().r200Kpc(seen.haloMassSun, 0) * 1000 * parsecM : spacing(TIDE) * parsecM * 1e6;
  return {
    address, name: seen.name, kind: 'galaxy', brightness: seen.haloMassSun ?? 0, atM: seen.atM, radiusM: 0, reachM, regional: true,
    axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]],
    async open(region: Region): Promise<Answer<Inside>> {
      const found = await stars();
      if (!found.ok) return found;
      const middle = region.centreM.map(x => x / parsecM) as Vec3, radiusPc = region.radiusM / parsecM;
      const nodes: PlaceNode[] = [];
      if (radiusPc <= SINGLE_STARS_PC) {
        for (const near of found.value.near(middle, radiusPc, MOST_STARS)) nodes.push(star(near.address, near.atPc, near.massSun, near.lightLsunR ?? 0));
        return succeeded({ nodes, paths: [], missing: [] });
      }
      const branches = found.value.branches;
      if (!branches) return succeeded({ nodes, paths: [], missing: [{ kind: 'part-not-in-yet', what: 'star cells of this galaxy' }] });
      const reaches = (cell: StarCell) => len(sub(cell.atPc, middle)) <= radiusPc + cell.edgePc;
      let cells = branches.cells.filter(reaches);
      while (cells.length && cells[0]!.edgePc > radiusPc / CELLS_ACROSS && cells.length < MOST_STARS) {
        const finer = cells.flatMap(cell => cell.children()).filter(cell => cell.count > 0 && reaches(cell));
        if (!finer.length || finer.length > MOST_STARS * 4) break;
        cells = finer;
      }
      for (const cell of cells.sort((a, b) => b.lightLsunR - a.lightLsunR).slice(0, MOST_STARS)) nodes.push({
        address: `${address}#${cell.level}/${cell.cell.join('/')}`, name: `${cell.count.toPrecision(3)} stars`, kind: 'stars',
        brightness: cell.lightLsunR, atM: metres(cell.atPc), radiusM: 0, reachM: cell.edgePc * parsecM,
      });
      for (const cluster of branches.clusters.filter(c => len(sub(c.atPc, middle)) <= radiusPc + c.radiusPc)) nodes.push({
        address: `${address}#cluster ${cluster.first.join('/')}`, name: `${cluster.kind.replace('-', ' ')} of ${cluster.count}`, kind: cluster.kind,
        brightness: cluster.lightLsunR, atM: metres(cluster.atPc), radiusM: cluster.radiusPc * parsecM, reachM: cluster.radiusPc * parsecM,
      });
      return succeeded({ nodes, paths: [], missing: [] });
    },
    async child(key: PlaceKey): Promise<Answer<PlaceNode>> {
      const found = await stars();
      const at = found.ok ? found.value.branches?.star(key) : undefined;
      if (at && !at.ok) return at;
      return succeeded(at ? star(key, at.value.atPc, at.value.massSun, at.value.lightLsunR)
        : starNode(take, moment, key, { name: 'Star', atM: [0, 0, 0], brightness: 0, radiusM: 0, reachM: SYSTEM_ANCHOR_AU * astronomicalUnitM }));
    },
  };
}
