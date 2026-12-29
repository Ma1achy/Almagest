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

export function shownAt({ levels, leaves, crownM }: Skeleton, fineM: number): Skeleton {
  const last = levels.findIndex(({ errorM }) => errorM < fineM), shoots = crownM ? Math.ceil((crownM[0] / (2 * fineM)) ** 2) : 0;
  return { levels: last < 0 ? levels : levels.slice(0, last + 1), leaves: 3 * shoots < leaves.length ? leaves.slice(0, 3 * shoots) : leaves, crownM };
}
