import { FRAME } from './svg';

export interface WorldFacts { readonly radiusM: number; readonly warmthK: number; readonly wet: number; readonly airPa: number; readonly starK: number }
const FULL_M = 1.6e7, FULL_PX = 62;
export function worldSketch({ radiusM, warmthK, wet, airPa, starK }: WorldFacts): string {
  const r = Math.min(FULL_PX, FULL_PX * radiusM / FULL_M), x = FRAME.width / 2, y = FRAME.height / 2 - 8, sea = y + r - 2 * r * wet, half = Math.sqrt(Math.max(0, r * r - (sea - y) ** 2));
  const facts = `${Math.round(radiusM / 1000)} km, ${Math.round(warmthK)} K, ${Number((airPa / 1e5).toPrecision(3))} bar, star ${Math.round(starK)} K`;
  return `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="none" stroke="#ccc"/><line x1="${(x - half).toFixed(1)}" y1="${sea.toFixed(1)}" x2="${(x + half).toFixed(1)}" y2="${sea.toFixed(1)}" stroke="#69c"/><text x="${x}" y="${FRAME.height - 6}" fill="#ccc" font-size="9" text-anchor="middle">${facts}</text>`;
}
