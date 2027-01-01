import * as det from '../../../../../../../core/math/det';
import { magnitude, scale, sub } from '../../../../../../../core/math/vec';
import type { Vec3 } from '../../../../../../../core/physics/frames/coordinates';
import { broken, failed, succeeded, unhandled } from '../../../../../../../core/result';
import type { Answer } from '../../../../../../../universe/address/faces';
import { placeKey, placeParts, starPart } from '../../../../../../../universe/address/place-key';
import { drifterAtCell, isDrifterCell } from '../../../../../../../universe/births/drifters';
import { birthMomentOf, ageMyrAtMoment } from '../../../../../../../universe/births/history';
import { catalogueAddress } from '../../../../../../../universe/catalogue/address';
import { binaryDriftCells, binaryLevel, vtCellSize } from '../../../../../../../universe/web/lattice';
import type { Moment } from '../../../../../../../universe/time/clock';
import { CLUSTER_RANK } from '../../../../physics/nebular/families';
import type { DrifterNear, StarCell, StarCluster, TreeStar } from '../../gives';
import { ownerOf, type StarBlocks } from './blocks';
import { FAINT_RANK } from './individuals';
import { inGroup } from './groups';

export function drifterIn(galaxy: string, seed: number, moment: Moment, unitPc: number, address: string): Answer<DrifterNear> {
  const parts = placeParts(address), home = catalogueAddress(galaxy);
  const absent = failed({ kind: 'nothing-there', address, what: 'a free-floating world' });
  if (!parts.ok || !home.ok || parts.value.galaxy !== galaxy || !parts.value.star || !isDrifterCell(parts.value.star)) return absent;
  const star = parts.value.star;
  const world = drifterAtCell(seed, home.value, star);
  if (!world.ok) {
    const fault = world.error;
    switch (fault.kind) {
      case 'no-drifter-at-cell': return absent;
      case 'kept-record': return failed({ kind: 'part-not-in-yet', what: fault.say });
      case 'invalid-address': return failed({ kind: 'outside-law', law: 'drifters', says: fault.say });
      default: return unhandled(fault);
    }
  }
  const { massKg, ageGyr, atGalaxyUnits } = world.value;
  const ageMyr = ageMyrAtMoment(birthMomentOf(ageGyr), moment);
  return ageMyr < 0 ? absent : succeeded({
    address: placeKey({ galaxy, star }), atPc: scale(atGalaxyUnits, unitPc), massKg, ageGyr: ageMyr / 1000,
  });
}

const clusterKey = (place: TreeStar['place']) => starPart([place[0], place[1], place[2], place[3], CLUSTER_RANK]);

export function clusterIndex(groups: readonly StarCluster[]) {
  const index = new Map<string, StarCluster>();
  for (const group of groups) {
    const key = clusterKey(group.first);
    if (index.has(key)) return broken('Give each cluster a distinct part, birth slot, generation and member group.');
    index.set(key, group);
  }
  return index;
}

export function starIn(galaxy: string, field: StarBlocks, block: StarBlocks['block'], cells: readonly StarCell[], groups: ReadonlyMap<string, StarCluster>, address: string): Answer<TreeStar> {
  const parts = placeParts(address);
  const absent = failed({ kind: 'nothing-there', address, what: 'star' });
  if (!parts.ok || parts.value.galaxy !== galaxy || !parts.value.star || isDrifterCell(parts.value.star)) return absent;
  const place = parts.value.star, rank = place[4];
  if (rank >= CLUSTER_RANK) {
    const group = groups.get(clusterKey(place));
    return group ? inGroup(group, rank, address) : absent;
  }
  if (!place[0]) return field.member(place);
  const [level, x, y, z] = place;
  if (rank < FAINT_RANK) {
    const picked = block(level, x, y, z);
    if (!picked.ok) return picked;
    const star = picked.value.stars.find(row => row.place[4] === rank);
    return star ? succeeded(star) : absent;
  }
  return faintIn(cells, place, address);
}

export function faintIn(cells: readonly StarCell[], place: TreeStar['place'], address: string): Answer<TreeStar> {
  const [level, x, y, z] = place;
  const owner = ownerOf(cells, level, x, y, z);
  const star = owner?.stars().find(row => row.place.every((n, i) => n === place[i]));
  return star ? succeeded(star) : failed({ kind: 'nothing-there', address, what: 'star' });
}

export function neighbours(cells: readonly StarCell[], clusters: readonly StarCluster[], middlePc: Vec3, radiusPc: number, most: number, unitPc: number) {
  const hits: { star: TreeStar; distance: number }[] = [];
  if (!(most > 0 && radiusPc >= 0)) return [];
  const away = (point: Vec3) => magnitude(sub(point, middlePc));
  const marginPc = binaryDriftCells(binaryLevel) * vtCellSize(binaryLevel) * unitPc;
  let reach = radiusPc;
  function include(star: TreeStar) {
    const distance = away(star.atPc);
    if (distance > reach) return;
    hits.push({ star, distance });
    if (hits.length >= most) {
      hits.sort((a, b) => a.distance - b.distance);
      if (hits.length > most) hits.pop();
      reach = hits[hits.length - 1]!.distance;
    }
  }
  function descend(layer: readonly StarCell[]) {
    const order = layer.map(cell => {
      const distance = det.hypot(...sub(cell.atPc, middlePc).map(x => Math.max(0, Math.abs(x) - cell.edgePc / 2)));
      return { cell, distance };
    }).sort((a, b) => a.distance - b.distance);
    for (const { cell, distance } of order) {
      if (distance > reach + marginPc) break;
      for (const star of cell.stars()) include(star);
      descend(cell.children());
    }
  }
  descend(cells);
  for (const group of clusters) {
    if (away(group.atPc) > reach + group.radiusPc) continue;
    for (let i = 0; i < group.count; i++) {
      const member = group.member(i);
      if (!member.ok) return broken('Every cluster member within the count must be present');
      include(member.value);
    }
  }
  return hits.sort((a, b) => a.distance - b.distance).map(hit => hit.star);
}
