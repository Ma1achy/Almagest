import { PRESETS } from './presets';

/**
 * The ring radius the page gives the galaxy-scale lens presets (`lensAuto`, ADR 0120): 1.7 of the
 * lensing galaxy's effective radius `re`. v21 draws the ring at 2.1–3 of it; a real one lies inside
 * the half-light radius (θE ≈ 0.5–1 Re), but the drawn galaxy's glare swallows a ring there (checked
 * at 1.3 Re), so the page takes the smallest ratio at which the ring still reads. The cluster is
 * left alone: its Einstein radius is the cluster's, not a galaxy's.
 */
export const RING_PER_RE = 1.7;

/** The overrides that set a lens preset's ring radius, or none for any other preset. */
export function lensRingOverrides(name: string): { lensR?: number } {
  const p = PRESETS[name];
  if (!p || !name.startsWith('Lens: ') || p.lensCluster || p.lensR === undefined) return {};
  const re = p.re ?? 0.7;
  return { lensR: Math.round(RING_PER_RE * re * 100) / 100 };
}
