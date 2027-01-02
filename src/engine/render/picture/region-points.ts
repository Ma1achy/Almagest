import { BoundedMap } from '../../../core/memory/cache';
import { NEBULA_POINT_FLOATS, type NebulaPoints } from '../volume/nebulae/points';
import type { Channels } from './bands';
import { FRAME_POINT_WORDS, type PackedFramePointBatch, type RowEdits } from './contract';
import { packNebulaPoints } from './galaxy';
import { editsAfter, editsAnew } from './row-edits';

interface Held { readonly id: object; readonly data: Float32Array; dark: ReadonlyMap<number, number>; edits: RowEdits }

export class RegionPoints {
  private readonly held = new BoundedMap<string, Held>(256);

  clear(): void { this.held.clear(); }

  of(points: NebulaPoints, channels: Channels, unitPc: number, frame: number): PackedFramePointBatch {
    const { base = points.key, count, rows } = points, key = `regions ${base}|${unitPc}|${frame}`, dark = new Map(points.dark?.map((i, k) => [i, points.left?.[k] ?? 0]));
    let held = this.held.get(key);
    if (!held) this.held.set(key, held = { id: {}, data: packNebulaPoints(points, channels, unitPc, frame).data, dark, edits: editsAnew() });
    const { data } = held, had = held.dark, changed = [...[...dark].filter(([i, left]) => had.get(i) !== left).map(([i]) => i), ...[...had.keys()].filter(i => !dark.has(i))];
    if (changed.length) {
      for (const i of changed) {
        const one = { key, count: 1, takenW: points.takenW, rows: rows.subarray(i * NEBULA_POINT_FLOATS, (i + 1) * NEBULA_POINT_FLOATS), dark: dark.has(i) ? [0] : [], left: [dark.get(i) ?? 0] };
        data.set(packNebulaPoints(one, channels, unitPc, frame).data, i * FRAME_POINT_WORDS);
      }
      held.dark = dark;
      held.edits = editsAfter(held.edits, changed.map(first => ({ first, count: 1 })));
    }
    return { key, id: held.id, data, count, edits: held.edits, hasOpaque: false, generalCandidates: count };
  }
}
