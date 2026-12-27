/** `errorM`: nothing longer is missing, and no line lies farther from its place. `ends`: both of each line on the thing's own axes, m. */
export interface Lines { errorM: number; ends: Float32Array; radiiM: Float32Array }
export interface Skeleton {
    levels: Lines[];
    leaves: Float32Array;
  /** Half its width, and the heights between which it lies, m; null: bare. */ crownM: readonly [number, number, number] | null;
}
