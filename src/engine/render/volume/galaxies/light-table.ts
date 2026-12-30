import type { FillStep } from '../../picture/contract';

const CELLS = 64 * 64 * 12, CELLS_PER_GROUP = 64;
const GRID_ROWS = 128, GRID_GROUPS_ACROSS = 32, GRID_GROUPS = 4, GRID_ROWS_PER_GROUP = 8;
// source: shaders/light-fill.wgsl, the grid, the moments and two turns of scattered light
const WORK_WORDS = 256 * 128 * 64 * 3 + CELLS * 72 + 2 * CELLS * 8;

export const LIGHT_TABLE_ROWS = 4 * CELLS;

const cells = (entry: string, order: number, groups: number): FillStep[] =>
  Array.from({ length: CELLS / CELLS_PER_GROUP / groups }, (_, i) => ({ entry, order, first: i * groups * CELLS_PER_GROUP, groups }));

const light: FillStep[] = [
  ...Array.from({ length: GRID_ROWS / GRID_ROWS_PER_GROUP * GRID_GROUPS_ACROSS / GRID_GROUPS }, (_, i) => {
    const across = GRID_GROUPS_ACROSS / GRID_GROUPS;
    return { entry: 'galaxyLightGrid', order: i % across * GRID_GROUPS * GRID_ROWS_PER_GROUP, first: Math.floor(i / across) * GRID_ROWS_PER_GROUP, groups: GRID_GROUPS };
  }),
  ...cells('galaxyLightGather', 0, 2), ...cells('galaxyLightGather', 1, 16), ...cells('galaxyLightGather', 2, 16),
];

export const LIGHT_FILL = {
  workBytes: 4 * WORK_WORDS,
  bandsFrom: light.length,
  steps: [...light, ...cells('galaxyLightBands', 0, 64), { entry: 'galaxyLightKnown', order: 0, first: 0, groups: 1 }],
};
