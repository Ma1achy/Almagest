import type { GrownAncestorHelix } from '../../../life/star-life/designs';
import { FRAME, onto } from './svg';

const X = FRAME.width / 2, Y = FRAME.height / 2, LINE = 'fill="none" stroke="#ccc"';
export function helixSketch({ primarySpineKm, daughterSpineKm }: GrownAncestorHelix): string {
  const all = [...primarySpineKm, ...daughterSpineKm], to = onto([Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[2])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[2]))]);
  return [primarySpineKm, daughterSpineKm].map(spine => `<polyline points="${spine.map(p => `${to.x(p[0])},${to.y(p[2])}`).join(' ')}" ${LINE}/>`).join('');
}
const UM = 6;
export function shellSketch(radiusUm: number, coatUm: number, cores: number): string {
  const r = radiusUm * UM, core = r / 5;
  return `<circle cx="${X}" cy="${Y}" r="${r.toFixed(1)}" fill="none" stroke="#ccc" stroke-width="${Math.max(1, coatUm * UM).toFixed(1)}"/>` + Array.from({ length: Math.round(cores) }, (_, i) => `<circle cx="${(X + (i - (cores - 1) / 2) * 3 * core).toFixed(1)}" cy="${Y}" r="${core.toFixed(1)}" ${LINE}/>`).join('');
}
const BODY = 24;
export function hunterSketch(arms: number, reach: number): string {
  const n = Math.round(arms);
  return `<circle cx="${X}" cy="${Y}" r="${BODY}" ${LINE}/>` + Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n, out = BODY * (1 + reach); return `<line x1="${(X + BODY * Math.cos(a)).toFixed(1)}" y1="${(Y + BODY * Math.sin(a)).toFixed(1)}" x2="${(X + out * Math.cos(a)).toFixed(1)}" y2="${(Y + out * Math.sin(a)).toFixed(1)}" stroke="#ccc"/>`; }).join('');
}
const METRE = 250;
export const drumSketch = (acrossM: number, longM: number): string => {
  const w = Math.min(FRAME.width - 20, longM * METRE), h = Math.min(FRAME.height - 20, acrossM * METRE);
  return `<rect x="${(X - w / 2).toFixed(1)}" y="${(Y - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ${LINE}/><line x1="${(X - w / 2).toFixed(1)}" y1="${Y}" x2="${(X + w / 2).toFixed(1)}" y2="${Y}" stroke="#69c"/>`;
};
