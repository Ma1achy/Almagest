// source: Kelsall+1998, smooth cloud: cross-section per volume at 1 AU (per AU), its fall with radius, and its fan shape.
export const ZODI = { n0: 1.13e-7, alpha: 1.34, beta: 4.14, gamma: .942, mu: .189, kelvin: 286, cooling: .467,

  phase: [-.942, .121, -.165] as const,

  inner: (286 / 1500) ** (1 / .467), outer: 5.2 };
export const SUN_L = (6.957e8) ** 2 * 5772 ** 4;
// source: Share of light scattered: .204, .255 and .210 at 1.25, 2.2 and 3.5 um (Kelsall+1998); shortward of that .19 [set by the sky's own V of 23.3 mag per square second of arc at the pole of the ecliptic, 60 S10: Leinert+1998]. None in the heat.
export function zodiAlbedo(um: number): number {
  const at = [[.55, .19], [1.25, .204], [2.2, .255], [3.5, .21], [4.9, .05], [6, 0]] as const;
  if (um <= at[0][0]) return at[0][1];
  for (let i = 1; i < at.length; i++) if (um <= at[i]![0]) return at[i - 1]![1] + (at[i]![1] - at[i - 1]![1]) * (um - at[i - 1]![0]) / (at[i]![0] - at[i - 1]![0]);
  return 0;
}
// source: Grains some 30 um across send out less at longer waves [the DIRBE fit's emissivities, about .65 at 100 um, as a power law].
export const emissivity = (um: number) => Math.min(1, (30 / um) ** .35);
export const PHASE_SUM = (() => { let s = 0; const n = 2000; for (let i = 0; i < n; i++) { const a = Math.PI * (i + .5) / n; s += phaseRaw(a) * 2 * Math.PI * Math.sin(a) * Math.PI / n; } return s; })();
function phaseRaw(a: number) { const [c0, c1, c2] = ZODI.phase; return Math.max(0, c0 + c1 * a + Math.exp(c2 * a)); }
export const zodiPhase = (cos: number) => phaseRaw(Math.acos(Math.min(1, Math.max(-1, cos)))) / PHASE_SUM;
export function zodiDensity(r: number, z: number) {
  const zeta = Math.abs(z) / Math.max(r, 1e-9), g = zeta < ZODI.mu ? zeta * zeta / (2 * ZODI.mu) : zeta - ZODI.mu / 2;
  return ZODI.n0 * r ** -ZODI.alpha * Math.exp(-ZODI.beta * g ** ZODI.gamma);
}
