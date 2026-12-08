import { PRESETS } from './presets';

/**
 * The ring radius the page gives the galaxy-scale lens presets (`lensAuto`, ADR 0120, 0126): 1.0 of
 * the lensing galaxy's effective radius `re`, inside the half-light radius where real rings lie
 * (θE ≈ 0.5–1 Re; v21 draws it at 2.1–3). Real rings are found by subtracting the lens galaxy's
 * light first; the drawn host's own stipple is the glare that swallowed a ring there (headless
 * renders at 1.0 Re with 9500 host stars show a solid blob), so the same overrides thin the host to
 * `HOST_STARS`, which leaves the ring as a dark band round a lighter interior. The cluster is left
 * alone: its Einstein radius is the cluster's, not a galaxy's.
 */
export const RING_PER_RE = 1.0;
export const HOST_STARS = 2500;

/** The overrides that set a lens preset's ring radius, or none for any other preset. */
export function lensRingOverrides(name: string): { lensR?: number; stars?: number } {
  const p = PRESETS[name];
  if (!p || !name.startsWith('Lens: ') || p.lensCluster || p.lensR === undefined) return {};
  const re = p.re ?? 0.7;
  return {
    lensR: Math.round(RING_PER_RE * re * 100) / 100,
    stars: Math.min(p.stars ?? 9500, HOST_STARS),
  };
}
