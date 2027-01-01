import type { Patch } from '../../../kinds/land/planet/land/ground/patch';

export interface StageMove { readonly from: string; readonly to: string; pages: number; mostM: number; nodes: number; shore: number; movesM: number[]; reliefM: number[]; readonly at: string }

// source: OURS, enough pages for a median that a few steep ones do not move
const KEPT = 128;
const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export class StageMoves {
  private readonly all = new Map<string, StageMove>();

  note(tile: string, before: Patch | undefined, after: Patch) {
    const from = before?.stage ?? 'solved', to = after.stage ?? 'solved', { heightM } = after;
    if (!before || from === to || before.heightM.length !== heightM.length) return;
    const key = `${from} ${to}`, row = this.all.get(key) ?? { from, to, pages: 0, mostM: 0, nodes: 0, shore: 0, movesM: [], reliefM: [], at: tile };
    this.all.set(key, row);
    const moved = Array.from(heightM, (height, n) => Math.abs(height - before.heightM[n]!));
    row.pages++;
    row.nodes += heightM.length;
    row.mostM = Math.max(row.mostM, ...moved);
    for (let n = 0; n < heightM.length; n++) row.shore += Number((before.waters[n] ?? 0) > .5 !== (after.waters[n] ?? 0) > .5);
    if (row.movesM.length < KEPT) { row.movesM.push(median(moved)); row.reliefM.push(after.highM - after.lowM); }
  }

  get rows() { return [...this.all.values()].map(({ movesM, reliefM, shore, nodes, ...row }) => ({ ...row, medianM: median(movesM), reliefM: median(reliefM), shoreShare: shore / Math.max(1, nodes) })); }
}
