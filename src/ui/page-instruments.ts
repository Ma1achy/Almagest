import type { Numbers } from './overlay';

export interface PageInstruments {
  read(stages: boolean, graph: boolean): Numbers;
  readonly numbers: { read(): { rate: number | null; gap: number | null; worst1: number | null } };
}
