import { vtCellSize } from '../../../../../../../universe/web/lattice';
import type { GalaxyStructureContext } from '../../../galaxy-field';
import { EMPTY_CELL_F32 } from '../points';
import { StarfieldCells } from '../cells';
import { broken } from '../../../../../../../core/result';
import { wordOf } from '../../../../../../../universe/address';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../../../types';
import type { StellarBranches } from '../../gives';

interface Points {
  block: Float32Array;
  sourceAnchors?: Int32Array;
}

class StellarProjection {
  private readonly visible = new WeakMap<Float32Array, Points>();
  constructor(private readonly branches: StellarBranches) {}

  select(raw: Points, level: number, x: number, y: number, z: number): Points {
    const { block, sourceAnchors } = raw;
    if (!block.length) return raw;
    const saved = this.visible.get(block);
    if (saved) return saved;
    const members = this.branches.block(level, x, y, z);
    if (!members.ok) return broken('Use lattice coordinates for projected stars.');
    const ids = new Set<number>();
    for (const star of members.value.stars) {
      if (star.progenitorMassSun === undefined) ids.add(wordOf(star.place));
    }
    const words = new Uint32Array(block.buffer, block.byteOffset, block.length);
    const kept = new Uint32Array(ids.size * stride);
    const owners = sourceAnchors && new Int32Array(ids.size);
    let n = 0;
    for (let i = 0; i < words.length; i += stride) {
      if (!ids.has(words[i + Word.seed_id]!)) continue;
      kept.set(words.subarray(i, i + stride), n * stride);
      if (owners) owners[n] = sourceAnchors![i / stride]!;
      n++;
    }
    if (n !== ids.size) return broken('Draw the camera block made by the same galaxy recipe and date as its stellar census.');
    const points = { block: new Float32Array(kept.buffer), sourceAnchors: owners };
    this.visible.set(block, points);
    return points;
  }
}

export class ProjectedCells extends StarfieldCells {
  private selection?: { context: GalaxyStructureContext; projection: StellarProjection };

  useCatalogue(branches: StellarBranches) {
    if (!this.ctx) return broken('Set the galaxy model before binding its stellar census.');
    this.selection = { context: this.ctx, projection: new StellarProjection(branches) };
    this.lastPoseKey = '';
    this.prevCopiedCount = -1;
  }

  cell(level: number, x: number, y: number, z: number) {
    return this.ctx ? this.visibleCell(level, x, y, z, vtCellSize(level)).block : EMPTY_CELL_F32;
  }

  protected visibleCell(level: number, x: number, y: number, z: number, edge: number, key?: number) {
    const raw = this.getOrGenerateOctreeCell(level, x, y, z, edge, key);
    if (!this.selection || this.selection.context !== this.ctx) return raw;
    return { ...this.selection.projection.select(raw, level, x, y, z), hit: raw.hit };
  }
}
