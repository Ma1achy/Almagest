import { broken } from '../../../result';

export const criticalImpactM = 3 * Math.sqrt(3);

export function kerrBoundary(spin: number, inclination: number, azimuth: number) {
  if (!(Math.abs(spin) < 1 && inclination >= 0 && inclination <= Math.PI && Number.isFinite(azimuth))) {
    broken('Invalid Kerr spin or angle', RangeError);
  }
  const c = Math.cos(azimuth), s = Math.sin(azimuth);
  if (spin === 0) return { x: criticalImpactM * c, y: criticalImpactM * s, orbitM: 3 };
  const offset = spin * Math.sin(inclination);
  const gap = Math.sqrt(1 - spin * spin);
  let lo = 1 + gap, hi = 5;
  for (let i = 0; i < 60; ++i) {
    const r = (lo + hi) / 2;
    const delta = (r - 1 - gap) * (r - 1 + gap);
    const x = 2 * r * Math.sqrt(delta) / (r - 1) * c - offset;
    if (r * r + spin * spin - 2 * r * delta / (r - 1) + offset * x > 0) lo = r;
    else hi = r;
  }
  const r = (lo + hi) / 2;
  const radius = 2 * r * Math.sqrt((r - 1 - gap) * (r - 1 + gap)) / (r - 1);
  return { x: radius * c - offset, y: radius * s, orbitM: r };
}
