/**
 * Per-step volume march rewrite toggles (exp/step-rewrites).
 * Bitmask 0 reproduces base arch/octree (f3835eb7) exactly; each bit maps to
 * a pipeline-overridable WGSL constant so disabled paths have zero runtime
 * or register cost.
 */
export const STEP_REWRITE_SOLAR_BRANCH = 1 << 0;
export const STEP_REWRITE_DEAD_WORK    = 1 << 1;
export const STEP_REWRITE_LEVEL_FROXEL = 1 << 2;
export const STEP_REWRITE_STELLAR      = 1 << 3;
export const STEP_REWRITE_TRANS        = 1 << 4;
export const STEP_REWRITE_REGS         = 1 << 5;
export const STEP_REWRITE_CELL_CACHE   = 1 << 6;
export const STEP_REWRITE_COMPACT_MEM  = 1 << 7;
/** Separately toggled (Item 9): vectorised triple32 GAMER lattice hash (changes noise realisation, preserves statistics). */
export const STEP_REWRITE_FAST_HASH    = 1 << 8;

/**
 * Default bitmask enabled in production on exp/step-rewrites:
 * Items 1-6 + 8 (exact/bounded rewrites + compact r16f atlas).
 * Item 7 (cell cache) is off by default (regressed on M3 due to +9 live regs & SIMD divergence).
 * Item 9 (triple32 GAMER hash) is separately toggled (changes noise realisation; stats <0.2%).
 */
export const STEP_REWRITES_DEFAULT =
  STEP_REWRITE_SOLAR_BRANCH |
  STEP_REWRITE_DEAD_WORK |
  STEP_REWRITE_LEVEL_FROXEL |
  STEP_REWRITE_STELLAR |
  STEP_REWRITE_TRANS |
  STEP_REWRITE_REGS |
  STEP_REWRITE_COMPACT_MEM;

/** Read optional harness override from globalThis.__stepRewrites. */
export function defaultStepRewrites(): number {
  const g = globalThis as { __stepRewrites?: number };
  return typeof g.__stepRewrites === 'number' ? g.__stepRewrites : STEP_REWRITES_DEFAULT;
}

/** Pipeline specialization constants for dust-volume-march.wgsl `main`. */
export function marchRewriteConstants(mask: number): Record<string, number> {
  return {
    RW_SOLAR_BRANCH: (mask & STEP_REWRITE_SOLAR_BRANCH) ? 1 : 0,
    RW_DEAD_WORK: (mask & STEP_REWRITE_DEAD_WORK) ? 1 : 0,
    RW_LEVEL_FROXEL: (mask & STEP_REWRITE_LEVEL_FROXEL) ? 1 : 0,
    RW_STELLAR: (mask & STEP_REWRITE_STELLAR) ? 1 : 0,
    RW_TRANS: (mask & STEP_REWRITE_TRANS) ? 1 : 0,
    RW_REGS: (mask & STEP_REWRITE_REGS) ? 1 : 0,
    RW_CELL_CACHE: (mask & STEP_REWRITE_CELL_CACHE) ? 1 : 0,
    RW_COMPACT_MEM: (mask & STEP_REWRITE_COMPACT_MEM) ? 1 : 0,
    RW_FAST_HASH: (mask & STEP_REWRITE_FAST_HASH) ? 1 : 0,
  };
}
