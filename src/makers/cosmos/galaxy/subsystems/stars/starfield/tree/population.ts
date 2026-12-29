import { heaviestLivingMsun } from '../../../../laws/structure/structures';
import { scale } from '../../../../../../../core/math/vec';
import type { Vec3 } from '../../../../../../../core/physics/frames/coordinates';
import { inSpace } from '../../../../../../../core/random/chain';
import { broken } from '../../../../../../../core/result';
import { vtCellSize, vtRootLevel, VT_LEVEL_MAX, VT_INTERIOR } from '../../../../../../../universe/web/lattice';
import type { GalaxyLaws } from '../../../../laws/face';
import { starTreePopulationAt } from '../../../../laws/local/matter';
import { footprint } from '../../../../physics/gas/footprint';
import { inKiloparsecs } from '../../../../physics/reading';
import { binomial } from '../../../../scene/stellar/tree';
import type { StarCell, StellarBranches, StellarSum, TreeStar } from '../../gives';
import { cellDrifter, resolveBlock, totalOf, type StarBlocks } from './blocks';
import { individuals } from './individuals';

export function population(galaxy: string, laws: GalaxyLaws, field: StarBlocks, total: StellarSum,
  drifter: StellarBranches['drifter'], bright: readonly TreeStar[]) {
  const upperMassSun = heaviestLivingMsun(laws.record.causes.cosmicTimeGyr);
  const split = (level: number, start: Vec3, parent: StellarSum, resolved: readonly TreeStar[]): StarCell[] => {
    const edgePc = vtCellSize(level) * field.unitPc;
    const buckets = Array.from({ length: 8 }, () => [] as TreeStar[]);
    for (const row of resolved) {
      let index = 0;
      for (let axis = 0; axis < 3; axis++) {
        if (row.atPc[axis]! >= (start[axis]! + 1) * edgePc) index |= 1 << axis;
      }
      buckets[index]!.push(row);
    }
    const children = Array.from({ length: 8 }, (_, i) => {
      const cell = start.map((n, axis) => n + ((i >> axis) & 1)) as Vec3;
      const atPc = cell.map(n => (n + 0.5) * edgePc) as Vec3;
      const point = inKiloparsecs(atPc);
      let density = 0, brightness = 0;
      for (const { pointKpc, share } of footprint(laws.record.shape, point, vtCellSize(level) * laws.structure.units.kpcPerUnit, false)) {
        const part = starTreePopulationAt(laws, pointKpc);
        if (!part.ok) return broken('Every finite stellar subcell has a population: ' + part.error.kind);
        density += share * part.value.starsPerPc3;
        brightness += share * part.value.lightLsunPc3;
      }
      const seed = inSpace(laws.record.seed, 'place', level, ...cell);
      return { cell, atPc, density, brightness, seed, count: 0, light: 0, rows: buckets[i]! };
    });
    let remain = parent.count, light = 0;
    const occupied = children.filter(child => child.density > 0);
    if (parent.count && !occupied.length) return broken('A populated parent must contain stellar matter.');
    for (const [i, child] of occupied.entries()) {
      const { density, brightness } = child;
      let weight = density;
      for (let j = i + 1; j < occupied.length; j++) weight += occupied[j]!.density;
      child.count = i === occupied.length - 1 ? remain : binomial(remain, density / weight, child.seed);
      remain -= child.count;
      child.light = child.count * brightness / density;
      light += child.light;
    }
    return children.filter(child => child.count || child.rows.length).map(({ cell, atPc, count, light: share, rows }) => {
      const rest = {
        count,
        massSun: count ? parent.massSun * (count / parent.count) : 0,
        lightLsunR: count ? parent.lightLsunR * (share / light) : 0,
      };
      const sum = totalOf([rest, ...rows]);
      const leaf = level === VT_LEVEL_MAX || level > 0 && sum.count <= VT_INTERIOR ** 2;
      let held: ReturnType<typeof resolveBlock> | undefined;
      const draw = () => held ??= resolveBlock(field, level, cell, rest, leaf, upperMassSun);
      let smaller: StarCell[] | undefined;
      let members: TreeStar[] | undefined;
      const node: StarCell = {
        level, cell, atPc, edgePc, ...sum,
        drifter: cellDrifter(galaxy, drifter, level, cell),
        resolved: () => draw().rows,
        children() {
          if (leaf) return [];
          if (smaller) return smaller;
          const found = draw();
          return smaller = split(level + 1, scale(cell, 2), found.rest, rows.concat(found.rows));
        },
        stars() {
          if (!leaf) return [];
          if (members) return members;
          const found = draw();
          return members = individuals(galaxy, laws, { ...node, ...found.rest }).concat(rows, found.rows);
        },
      };
      return node;
    });
  };
  let extent = laws.contractedHalo.r200 / laws.structure.units.kpcPerUnit;
  for (const star of bright) for (const coordinatePc of star.atPc) extent = Math.max(extent, Math.abs(coordinatePc) / field.unitPc);
  const level = vtRootLevel(extent, extent);
  return split(vtCellSize(level) < extent ? level - 1 : level, [-1, -1, -1], total, bright);
}
