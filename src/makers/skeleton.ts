export interface Lines {
  errorM: number;
  ends: Float32Array;
  radiiM: Float32Array;
}

export interface Skeleton {
  levels: Lines[];
  leaves: Float32Array;
  crownM: readonly [number, number, number] | null;
}
