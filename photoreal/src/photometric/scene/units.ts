// Keep the canonical disc and camera framing fixed as physical size varies.
export const DISC_SCALE_U = 0.55;

/** Mo–Mao–White size with r200 defined at 200 times the critical density.
 * G0 uses a combined energy/response factor of 0.68 at the MW pivot.
 * G1 can supply the halo and response without changing the scene geometry. */
export function kpcPerUnit(m200Solar: number, lambda = 0.035, response = 0.68): number {
  const G = 4.30091e-6; // kpc (km/s)² / solar mass
  const h0 = 0.07; // km/s/kpc
  const r200 = Math.cbrt((G * m200Solar) / (100 * h0 ** 2));
  return ((lambda / Math.SQRT2) * r200 * response) / DISC_SCALE_U;
}

/** Metrics only. Until abundance matching and population M/L are available,
 * use the design's MW pivot (M/L_r = 2, halo/stellar mass = 30). */
export function galaxyUnits(intrinsicLum1e6LsunR: number) {
  const m200Solar = intrinsicLum1e6LsunR * 1e6 * 2 * 30;
  return { m200Solar, kpcPerUnit: kpcPerUnit(m200Solar) };
}
