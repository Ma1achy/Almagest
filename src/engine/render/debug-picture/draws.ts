import type { SurfaceRange } from '../matter/surface/patches';


export interface Draw { name: string; rows?: number }

const solid = ['solidVertex', 'solidPixel'] as const;
export const kinds = [
  ['Patches', 'triangle-list', solid, 1],
  ['Lines', 'line-list', solid, 1],
  ['Marks', 'triangle-strip', ['markVertex', 'markPixel'], 2],
  ['Letters', 'triangle-strip', ['letterVertex', 'letterPixel'], 3],
] as const;

export type BareLayer = Lowercase<typeof kinds[number][0]>;
export interface LayerChoice { layers?: readonly BareLayer[] }
export interface BareEnds { readonly bareEnds?: readonly number[]; readonly markOverlays?: readonly import('./marks').OverlayRows[] }

export const isLayer = (word: string): word is BareLayer => kinds.some(([name]) => name.toLowerCase() === word);

export class BareLayers {
  private selected?: readonly BareLayer[];
  private readonly starts = kinds.map(() => 0);
  catalogue = true;
  private overlay = false;
  private showMarks = false;
  points: readonly SurfaceRange[] = [];
  covered: readonly SurfaceRange[] = [];

  uncovered(group: number, end: number, draw: (count: number, first: number) => void) {
    let first = this.first(group), rows = 0;
    const ranges = group === 0 && !this.overlay ? this.covered : group === 2 && !this.showMarks ? this.points : undefined;
    if (ranges) for (const range of ranges) {
      if (first < range.first) {
        draw(range.first - first, first);
        rows += range.first - first;
      }
      first = Math.max(first, range.first + range.count);
    }
    if (first < end) { draw(end - first, first); rows += end - first; }
    return rows;
  }

  set layers(choice: readonly BareLayer[] | undefined) { this.selected = choice; }

  update(reading?: BareEnds) {
    const catalogue = !this.selected || this.selected.includes('marks');
    const overlay = !!this.selected?.includes('patches');
    const showMarks = !!this.selected?.includes('marks');
    let changed = showMarks !== this.showMarks || catalogue !== this.catalogue || this.overlay !== overlay;
    this.overlay = overlay;
    this.showMarks = showMarks;
    this.catalogue = catalogue;
    for (let i = 0; i < kinds.length; i++) {
      const name = kinds[i]![0].toLowerCase() as BareLayer;
      const first = !this.selected || this.selected.includes(name) ? 0 : reading?.bareEnds?.[i] ?? Infinity;
      changed ||= this.starts[i] !== first;
      this.starts[i] = first;
    }
    return changed;
  }

  first(group: number) { return this.starts[group]!; }
}
