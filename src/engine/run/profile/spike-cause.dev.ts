import type { FrameRow } from './frame-ring.dev';

export const COST = ['pageMs', 'answerMs', 'chipMs', 'collectionMs', 'longTaskMs'] as const;
export const costOf = (row: FrameRow) => Math.max(...COST.map(column => row[column]));

export function causeOf(row: FrameRow, job: string) {
  const cost = costOf(row), queuedMs = Math.max(0, row.answerMs - row.workerMs);
  const parts: [string, number][] = [
    ['collection', row.collectionMs], ['upload', row.uploadMs], ['page thread', row.pageMs - row.uploadMs - row.collectionMs],
    ['worker: asking the tree', row.askMs], ['worker: choosing', row.pickMs], ['worker: making', row.makeMs],
    ['chip', row.chipMs], ['waiting for the worker', queuedMs], ['long task of the page', row.longTaskMs - row.pageMs],
  ];
  const [name, ms] = parts.reduce((a, b) => b[1] > a[1] ? b : a);
  if (ms >= cost / 2) return name === 'waiting for the worker' && job && row.longestJobMs >= ms / 2 ? 'maker ' + job : name;
  if (row.compiling || row.compiled) return 'compiling';
  if (row.waitedChip) return 'waiting on the chip';
  return 'not known: the largest part is ' + name;
}
