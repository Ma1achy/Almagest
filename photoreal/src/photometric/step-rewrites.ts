/**
 * Per-step volume march rewrite toggles (exp/step-rewrites).
 * Bitmask 0 reproduces base arch/octree (f3835eb7) exactly; each bit maps to
 * a pipeline-overridable WGSL constant so disabled paths have zero runtime
 * or register cost.
 */
export const STEP_REWRITE_SOLAR_BRANCH = 1 << 0;

/** Default bitmask enabled in production on exp/step-rewrites. */
export const STEP_REWRITES_DEFAULT = STEP_REWRITE_SOLAR_BRANCH;

/** Read optional harness override from globalThis.__stepRewrites. */
export function defaultStepRewrites(): number {
  const g = globalThis as { __stepRewrites?: number };
  return typeof g.__stepRewrites === 'number' ? g.__stepRewrites : STEP_REWRITES_DEFAULT;
}

/** Pipeline specialization constants for dust-volume-march.wgsl `main`. */
export function marchRewriteConstants(mask: number): Record<string, number> {
  return {
    RW_SOLAR_BRANCH: (mask & STEP_REWRITE_SOLAR_BRANCH) ? 1 : 0,
  };
}
