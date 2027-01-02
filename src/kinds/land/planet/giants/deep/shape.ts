// source: cloud/giant-descent src/volume.rs (band, column): where one deck begins and ends over a place, from how much cloud the weather holds there.
import { lump, ramp, type Grain } from './grain';

export interface Layer { readonly baseKm: number; readonly thickKm: number; readonly perKm: number; readonly mostPerKm: number; readonly vigour: number; readonly soft: number }
export interface Column { readonly base: number; readonly top: number; readonly cover: number; readonly blur: number; readonly rain: number }

export interface Reach { readonly unit: number; readonly cellKm: number }

export function column(deck: Layer, index: number, amount: number, grain: Grain, { unit: u, cellKm: cell }: Reach): Column {
  const d = deck, salt = 100 * index;
  if (amount < 0.02) return { base: d.baseKm, top: d.baseKm, cover: 0, blur: 1, rain: 0 };
  const wx = grain.plane(46 * u, 46 * u, salt + 1, 0, 0), wy = grain.plane(46 * u, 46 * u, salt + 2, 0, 0);
  const wx2 = grain.plane(15 * u, 15 * u, salt + 21, 0, 0), wy2 = grain.plane(15 * u, 15 * u, salt + 22, 0, 0);
  const de = u * (11 * wx + 3.2 * wx2), dn = u * (11 * wy + 3.2 * wy2);
  let lost = 0;
  const wave = (l: number, amp: number) => {
    const kept = ramp(1.6, 3.2, l * u / cell);
    if (kept < 1) lost += (1 - kept) * amp * amp;
    return kept;
  };
  const band = (l: number, amp: number, n: number) => {
    const k = wave(l, amp);
    return k > 0 ? k * amp * grain.flat(l * u, salt + n, de, dn) : 0;
  };
  const lumpy = (l: number, amp: number, n: number) => {
    const k = wave(l, amp);
    return k > 0 ? k * amp * (lump(grain.plane(l * u, l * u, salt + n, de, dn)) + 0.1) : 0;
  };
  const big = band(70, 0.20, 3) + band(29, 0.17, 4);
  const middle = lumpy(13, 0.13, 5) + lumpy(5.6, 0.065, 6);
  const edge = 0.17 + Math.sqrt(lost), c = amount + big + middle, cover = ramp(0.36 - edge, 0.36 + edge, c);
  lost = 0;
  const grows = 0.75 + 0.35 * d.vigour;
  const swell = band(95, 0.22, 8) + band(37, 0.15, 9);
  const lumps = lumpy(19, 0.30 * grows, 10) + lumpy(9.1, 0.09 * grows, 11);
  const depth = d.thickKm * (0.22 + 0.80 * Math.min(amount, 1.15)) * (0.35 + 0.65 * cover);
  const top = d.baseKm + depth + d.thickKm * (swell + lumps) * (0.25 + 0.75 * cover);
  const base = d.baseKm + d.thickKm * (0.10 * grain.plane(23 * u, 23 * u, salt + 14, de, dn) + 0.05 * (1 - cover)
    - 0.05 * lump(grain.plane(6 * u, 6 * u, salt + 15, de, dn)) * ramp(1.6, 3.2, 6 * u / cell));
  const wet = ramp(0.95, 1.35, c + 0.30 * grain.plane(24 * u, 24 * u, salt + 16, 0, 0));
  return { base, top: Math.max(top, base + 0.06 * d.thickKm), cover, blur: d.thickKm * (0.045 * d.soft + Math.sqrt(lost)), rain: wet * cover };
}
