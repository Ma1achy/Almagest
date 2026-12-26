/** A growing thing as its axes. */
/** `errorM`: nothing longer is missing, and no line lies farther from its place. `ends`: both of each line on the thing's own axes, m. */
export interface Lines { errorM: number; ends: Float32Array; radiiM: Float32Array }
export interface Skeleton {
  /** From coarse to fine. */ levels: Lines[];
  /** Where its leaves sit: some of all, the first few evenly among them. */ leaves: Float32Array;
  /** Half its width, and the heights between which it lies, m; null: bare. */ crownM: readonly [number, number, number] | null;
}
