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
/**
 * The ring radius the page draws (ADR 0128 (amended)): the θE that puts the images 0.1–0.17 of the plate from
 * the centre (84 px per unit on an 800 px plate), where a quad's four images and a cross's four
 * quasar images stand apart. At 1.0 Re (0.6–0.7 units, 50–60 px) they overlapped into one clump in
 * the real page; v21's 1.6–1.7 spread them across a third of the plate.
 */
export const RING_R_PAGE = 1.3;
/** the quad's source: small and near the centre, so its four images are four separate blobs */
export const QUAD_SRC_SIZE = 0.03;
export const QUAD_SRC_OFFSET = 0.03;
export const HOST_STARS = 900;
/** the drawn host is this fraction of its preset size, so the ring lies clear of it (ADR 0128) */
export const HOST_SHRINK = 0.3;
/** the source's size and the dots in its arcs on the page (`lensAuto`, ADR 0128): a thin ring needs a small source */
export const RING_SRC_SIZE = 0.05;
export const RING_DOTS = 2500;
/**
 * `skyLit` (ADR 0132): the ring radius per effective radius of a galaxy-scale lens. SLACS measures
 * θE/Re ≈ 0.6, from 0.2 to 1.3 (docs/research/deep-field-stars-lensing.md); a ring at 0.6 Re lies
 * inside the host's own light, which on a stipple plate is the glare ADR 0128 shrank the host to
 * escape, so the page takes the top of the measured range, the readable end of what real lenses do.
 */
export const LIT_RING_PER_RE = 1.3;

/** The overrides that set a lens preset's ring radius, or none for any other preset. */
export function lensRingOverrides(
  name: string,
  lit = false,
): {
  lensR?: number;
  lensSrc?: number;
  re?: number;
  stars?: number;
  lensSize?: number;
  lensStars?: number;
} {
  const p = PRESETS[name];
  if (!p || !name.startsWith('Lens: ') || p.lensCluster || p.lensR === undefined) return {};
  const re = p.re ?? 0.7;
  const lensR = Math.min(p.lensR, RING_R_PAGE);
  return {
    lensR,
    re: Math.round((lit ? lensR / LIT_RING_PER_RE : HOST_SHRINK * re) * 100) / 100,
    stars: Math.min(p.stars ?? 9500, HOST_STARS),
    // the giant arc keeps its preset's wide source: a big source near the caustic is what smears
    // into an arc (ADR 0128 (amended)); a thin one draws two blobs
    lensSize:
      name === 'Lens: giant arc'
        ? (p.lensSize ?? 0.15)
        : Math.min(p.lensSize ?? 0.28, name === 'Lens: a quad' ? QUAD_SRC_SIZE : RING_SRC_SIZE),
    ...(name === 'Lens: a quad' ? { lensSrc: QUAD_SRC_OFFSET } : {}),
    lensStars:
      name === 'Lens: giant arc' ? (p.lensStars ?? 6000) : Math.min(p.lensStars ?? 6000, RING_DOTS),
  };
}
