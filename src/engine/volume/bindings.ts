/**
 * VolumeSampler v1 host bindings (BRICKS.md section 7.1, revision 3b).
 * Group VT_GROUP, fixed layout. Every consumer pipeline binds the same
 * group built by the tree host; vt-traverse.wgsl declares these bindings.
 */
export const VT_GROUP = 1;
export const VT_BINDINGS = {
  systems: 0, nodes: 1, prims: 2, tables: 3, ssp: 4, comp: 5, frame: 6,
  /** 7, 9, 13 and 14 are free: C0 (sheet amplitudes) is fill-side only; C2 is unused. C1 holds halo-only r16float. */
  c1: 8, s0: 10, s1: 11, s2: 12,
  sampler: 15, gamerLut: 16, stats: 17, s3: 18, neb: 19, nebFrame: 20,
  /** 21: dust IR band table (uniform, dust-ir.wgsl). 22: gas maps (2d-array rgba16float, filterable); 23: their sampler (radius clamp, azimuth repeat). */
  dustIr: 21, gas: 22, gasSampler: 23,
  /** H II front maps (hii-march.wgsl): 2d-array of three rgba16float layers; the third is crafted gas (crafted-build.wgsl). */
  hii: 24,
  /** Small 3d tiles in one texture (tiles.ts): the stirring of ionised gas, the maps of planetary nebulae and the stored sum of regions. */
  tiles: 25,
  /** Maps of remnants and wind shells (kinds/remnant/march.wgsl), shapes and light in one atlas. 27 to 30 are the stored flows (flow-wgsl.ts). */
  shell: 26,
} as const;

/** Atlas formats per channel group. C1 holds halo-only r16float; S2 is [M/H] (amendment A1). */
export const VT_ATLAS_FORMAT = {
  c1: 'r16float',
  s0: 'rgba16float', s1: 'rgba16float', s2: 'rgba8unorm', s3: 'rgba16float',
} as const satisfies Record<string, GPUTextureFormat>;

/** Nebular uniforms (neb-fields.wgsl): composition and band tables, fixed row counts. */
export const VT_COMP_ROWS = 49 * 21;
export const VT_NEB_ROWS = 11 * 10 * 7;
/** NebFrame uniform: units vec4 (16 B). */
export const VT_NEB_FRAME_BYTES = 16;
/** VtFrame uniform: 3 x vec4 (48 B). */
export const VT_FRAME_BYTES = 48;
/** VtStats: 12 atomic u32. */
export const VT_STATS_BYTES = 48;
export const VtStatsWord = { contentMiss: 0, overlapDrop: 1, spans: 2, samples: 3, walkCut: 4, stepCut: 5, mostSpans: 6, mostIdle: 7, mostSingle: 8, singleCut: 9, rays: 10, steps: 11 } as const;
/** vt_frame.epoch.w flags. */
export const VT_FLAG_COUNT = 0x80000000;

/** Stored flows (flow.wgsl): records, library texture, block map, sampler. Always bound, read only by shaders spliced with a flow. */
export const VT_FLOW_BINDINGS = { flows: 27, texture: 28, map: 29, sampler: 30 } as const;
