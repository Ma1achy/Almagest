import { KAPPA_D } from './gas/metallicity';

// Both raster and volume measure peak optical depth along the shortest
// principal axis. The integrated column is invariant under rotation.
export function columnArea(sx: number, sy: number, sz: number) {
  return (sx * sy * sz) / Math.min(sx, sy, sz);
}

export function splatTau(massDust: number, sx: number, sy: number, sz: number, kpcPerUnit: number) {
  return KAPPA_D * massDust / (2 * Math.PI * columnArea(sx, sy, sz) * (1000 * kpcPerUnit) ** 2);
}
