/**
 * VolumeSampler v1 host bindings (BRICKS.md section 7.1, revision 3).
 * Group VT_GROUP, fixed layout. Every consumer pipeline binds the same
 * group built by the tree host; vt-traverse.wgsl declares these bindings.
 */
export const VT_GROUP = 1;
export const VT_BINDINGS = {
  systems: 0, nodes: 1, prims: 2, tables: 3, ssp: 4, dustIr: 5, frame: 6,
  c0: 7, c1: 8, c2: 9, s0: 10, s1: 11, s2: 12, l0: 13, l1: 14,
  sampler: 15, gamerLut: 16, stats: 17, s3: 18,
} as const;

/** Atlas formats per channel group. S2 is [M/H] (amendment A1). */
export const VT_ATLAS_FORMAT = {
  c0: 'rgba16float', c1: 'rgba16float', c2: 'rgba16float',
  s0: 'rgba16float', s1: 'rgba16float', s2: 'rgba8unorm', s3: 'rgba16float',
  l0: 'rgba16float', l1: 'rgba16float',
} as const satisfies Record<string, GPUTextureFormat>;

/** VtFrame uniform: 3 x vec4 (48 B). */
export const VT_FRAME_BYTES = 48;
/** VtStats: 4 atomic u32. */
export const VT_STATS_BYTES = 16;
export const VtStatsWord = { contentMiss: 0, overlapDrop: 1, spans: 2, samples: 3 } as const;
