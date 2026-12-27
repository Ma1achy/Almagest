export const VT_GROUP = 1;
export const VT_BINDINGS = {
  systems: 0, nodes: 1, prims: 2, tables: 3, ssp: 4, comp: 5, frame: 6,
  c1: 8, s0: 10, s1: 11, s2: 12,
  sampler: 15, gamerLut: 16, stats: 17, s3: 18, neb: 19, nebFrame: 20,
  dustIr: 21, gas: 22, gasSampler: 23,
  hii: 24,
  tiles: 25,
  shell: 26,
} as const;

export const VT_ATLAS_FORMAT = {
  c1: 'r16float',
  s0: 'rgba16float', s1: 'rgba16float', s2: 'rgba8unorm', s3: 'rgba16float',
} as const satisfies Record<string, GPUTextureFormat>;

export const VT_COMP_ROWS = 49 * 21;
export const VT_NEB_ROWS = 11 * 10 * 7;
export const VT_NEB_FRAME_BYTES = 16;
export const VT_FRAME_BYTES = 48;
export const VT_STATS_BYTES = 48;
export const VtStatsWord = { contentMiss: 0, overlapDrop: 1, spans: 2, samples: 3, walkCut: 4, stepCut: 5, mostSpans: 6, mostIdle: 7, mostSingle: 8, singleCut: 9, rays: 10, steps: 11 } as const;
export const VT_FLAG_COUNT = 0x80000000;

export const VT_FLOW_BINDINGS = { flows: 27, texture: 28, map: 29, sampler: 30 } as const;
