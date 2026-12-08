import { PRESETS } from './presets';

/**
 * The ring radius the page gives the galaxy-scale lens presets (`lensAuto`, ADR 0120, 0126): 1.0 of
 * the lensing galaxy's effective radius `re`, inside the half-light radius where real rings lie
 * (θE ≈ 0.5–1 Re; v21 draws it at 2.1–3). Real rings are found by subtracting the lens galaxy's
 * light first; the drawn host's own stipple is the glare that swallowed a ring there (headless
 * renders at 1.0 Re with 9500 host stars show a solid blob), so the same overrides thin the host to
 * `HOST_STARS`, which leaves the ring as a dark band round a lighter interior. Even thinned, the
 * host's stipple spreads over the ring (a real-browser look at 1.0 Re: a thick annulus fused with the
 * host), so ADR 0128 also draws the host at `HOST_SHRINK` of its preset size and the source smaller,
 * which leaves a ring round a clearly separate, compact host. The cluster is left alone: its
 * Einstein radius is the cluster's, not a galaxy's.
 */
export const RING_PER_RE = 1.0;
export const HOST_STARS = 900;
/** the drawn host is this fraction of its preset size, so the ring lies clear of it (ADR 0128) */
export const HOST_SHRINK = 0.3;
/** the source's size and the dots in its arcs on the page (`lensAuto`, ADR 0128): a thin ring needs a small source */
export const RING_SRC_SIZE = 0.05;
export const RING_DOTS = 2500;

/** The overrides that set a lens preset's ring radius, or none for any other preset. */
export function lensRingOverrides(name: string): {
  lensR?: number;
  re?: number;
  stars?: number;
  lensSize?: number;
  lensStars?: number;
} {
  const p = PRESETS[name];
  if (!p || !name.startsWith('Lens: ') || p.lensCluster || p.lensR === undefined) return {};
  const re = p.re ?? 0.7;
  return {
    lensR: Math.round(RING_PER_RE * re * 100) / 100,
    re: Math.round(HOST_SHRINK * re * 100) / 100,
    stars: Math.min(p.stars ?? 9500, HOST_STARS),
    lensSize: Math.min(p.lensSize ?? 0.28, RING_SRC_SIZE),
    lensStars: Math.min(p.lensStars ?? 6000, RING_DOTS),
  };
}
