import type { Hit } from '../search/find';
import type { Row } from './rows';
import * as say from './say';
import { grouped } from './sift';

export const differs = (h: Hit): string => h.kelvin !== undefined ? say.grouped(Math.round(h.kelvin / 100) * 100) + ' K' : [h.moons ? h.moons + (h.moons > 1 ? ' moons' : ' moon') : '', h.earths === undefined ? '' : (h.earths < 9.95 ? h.earths.toFixed(1) : String(Math.round(h.earths))) + (h.earths > .95 && h.earths < 1.05 ? ' Earth' : ' Earths')].filter(Boolean).join(', ');
export function farOnce(rows: readonly Row[]): Row[] {
  const out = [...rows];
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.head) continue; let j = i + 1; while (out[j] && !out[j]!.head) j++;
    const l = out.slice(i + 1, j), far = l[0]?.lead; if (l.length < 3 || !far || !l.every(r => r.differs !== undefined && r.lead === far)) continue;
    out[i] = { ...out[i]!, name: `${out[i]!.name}, ${far}` }; l.forEach((r, k) => { out[i + 1 + k] = { ...r, lead: r.differs || undefined }; });
  }
  return out;
}
export const isPlace = (r: Row) => !!(r.sign || r.spot) || r.id === 'date' || r.id === 'search-retry';
export function findLines(found: readonly Row[], near: readonly Row[], busy: boolean): Row[] {
  const lines = farOnce(grouped(found.filter(r => r.head || isPlace(r)))); if (lines.some(r => !r.head)) return lines;
  if (busy) return [...lines, { id: 'searching', name: 'Searching', head: true }];
  return [...lines, ...lines.length ? [] : [{ id: 'nothing', name: 'Nothing like that', head: true } as Row], ...grouped(near.filter(isPlace).slice(0, 3).map(r => ({ ...r, group: 'Nearest' })))];
}
