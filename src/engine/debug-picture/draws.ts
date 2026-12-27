

export interface Draw { name: string; rows: number }

const solid = ['solidVertex', 'solidPixel'] as const;
export const kinds = [
  ['Patches', 'triangle-list', solid, 1],
  ['Lines', 'line-list', solid, 1],
  ['Marks', 'triangle-strip', ['markVertex', 'markPixel'], 2],
  ['Letters', 'triangle-strip', ['letterVertex', 'letterPixel'], 3],
] as const;
