import type { PageName, PageTable } from '../../kinds/land/planet/land/page/table';

export interface LandReading {
  readonly table: PageTable;
  readonly made: { pages: number; workMs: number; longestMs: number; read: number; held: number; deepest: number; texelPx: number; late: number; coarser: number; };
  readonly ready: boolean;
  row(id: string): number | undefined;
  readonly bytes: number;
  keep: readonly PageName[];
  readonly pageWork: { picture: number; queue: readonly PageName[]; asked: Iterable<string>; failed: Iterable<[string, number]>; texelPx: number; moving: boolean; fits: number; hurry: number };
}
