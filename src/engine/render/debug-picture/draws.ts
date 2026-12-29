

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
export interface BareEnds { readonly bareEnds?: readonly number[] }

export const isLayer = (word: string): word is BareLayer => kinds.some(([name]) => name.toLowerCase() === word);

export class BareLayers {
  private selected?: readonly BareLayer[];
  private readonly starts = kinds.map(() => 0);
  catalogue = true;

  set layers(choice: readonly BareLayer[] | undefined) { this.selected = choice; }

  update(reading?: BareEnds) {
    const catalogue = !this.selected || this.selected.includes('marks');
    let changed = catalogue !== this.catalogue;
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
