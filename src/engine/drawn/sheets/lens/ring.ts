import { PRESETS } from '../presets';
export const RING_R_PAGE = 1.3;
/** the quad's source: small and near the centre, so its four images are four separate blobs */
export const QUAD_SRC_SIZE = 0.03;
export const QUAD_SRC_OFFSET = 0.03;
export const HOST_STARS = 900;
export const HOST_SHRINK = 0.3;
export const RING_SRC_SIZE = 0.05;
export const RING_DOTS = 2500;
// source: SLACS (theta_E/R_e ~ 0.2–1.3, median 0.6)
export const LIT_RING_PER_RE = 1.3;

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
