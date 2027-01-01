import { smoothstep01 } from '../../../core/math/smooth';
import type { WebCell, WebNode } from './tree';

// source: OURS, seconds in which the light of a part of the web goes over from one stand-in to the finer or coarser ones
const PASSES_S = .4;

function* upFrom(node: WebNode) { for (let at: WebNode | undefined = node; at; at = at.parent) yield at; }

export class WebPassages {
  private stood = new Map<WebCell, number>();
  private readonly leaving = new Map<WebCell, { readonly from: number; readonly startS: number }>();
  private built?: number;

  get moving() { return this.leaving.size; }

  take(chosen: readonly WebCell[], built: number, nowS?: number): ReadonlyMap<WebCell, number> {
    const { stood, leaving } = this, now = new Set(chosen), fresh = built !== this.built;
    this.built = built;
    if (fresh || nowS === undefined) leaving.clear();
    else {
      const came = new Set(chosen.filter(cell => !stood.has(cell)).map(({ node }) => node)), above = new Set([...came].flatMap(node => [...upFrom(node)]));
      for (const [cell, share] of stood) if (!now.has(cell) && !leaving.has(cell)) {
        if (above.has(cell.node) || [...upFrom(cell.node)].some(node => came.has(node))) leaving.set(cell, { from: share, startS: nowS });
      }
      for (const cell of chosen) leaving.delete(cell);
    }
    const shares = new Map<WebCell, number>(), over = new Map<WebNode, number>(), under = new Map<WebNode, number>();
    for (const [cell, { from, startS }] of leaving) {
      const share = from * (1 - smoothstep01(0, PASSES_S, nowS! - startS));
      if (share <= 0) { leaving.delete(cell); continue; }
      const { node } = cell;
      shares.set(cell, share);
      over.set(node, (over.get(node) ?? 0) + share);
      for (const up of upFrom(node)) if (up !== node) under.set(up, (under.get(up) ?? 0) + share * node.moments.light / (up.moments.light || 1));
    }
    for (const cell of chosen) {
      let share = 1 - (under.get(cell.node) ?? 0);
      if (over.size) for (const node of upFrom(cell.node)) share -= over.get(node) ?? 0;
      shares.set(cell, Math.max(0, share));
    }
    this.stood = shares;
    return shares;
  }
}
