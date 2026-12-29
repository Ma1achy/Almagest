/** The lines of Find, whoever draws them: only places and things, under their headings, a distance said once where all share it, and what is nearest where nothing is like it. */
import type { Hit } from '../search/find';
import type { Row } from './rows';
import * as say from './say';
import { grouped } from './sift';

/** What sets a thing apart from others of its kind, in few words. */
export const differs = (h: Hit): string => h.kelvin !== undefined ? say.grouped(Math.round(h.kelvin / 100) * 100) + ' K' : [h.moons ? h.moons + (h.moons > 1 ? ' moons' : ' moon') : '', h.earths === undefined ? '' : (h.earths < 9.95 ? h.earths.toFixed(1) : String(Math.round(h.earths))) + (h.earths > .95 && h.earths < 1.05 ? ' Earth' : ' Earths')].filter(Boolean).join(', ');
/** Where all of a heading are as far, the heading says so once, and each line what sets it apart instead. */
export function farOnce(rows: readonly Row[]): Row[] {
  const out = [...rows];
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.head) continue; let j = i + 1; while (out[j] && !out[j]!.head) j++;
    const l = out.slice(i + 1, j), far = l[0]?.lead; if (l.length < 3 || !far || !l.every(r => r.differs !== undefined && r.lead === far)) continue;
    out[i] = { ...out[i]!, name: `${out[i]!.name}, ${far}` }; l.forEach((r, k) => { out[i + 1 + k] = { ...r, lead: r.differs || undefined }; });
  }
  return out;
}
/** A place or a thing: it has a sign, a spot on the ground, or is a moment to go to; the way to start a broken search again stays too. Commands, cameras and settings are none. */
export const isPlace = (r: Row) => !!(r.sign || r.spot) || r.id === 'date' || r.id === 'search-retry';
/** `found`: the best first; `near`: the things at hand, for when nothing is like it; `busy`: the search goes on. */
export function findLines(found: readonly Row[], near: readonly Row[], busy: boolean): Row[] {
  const lines = farOnce(grouped(found.filter(r => r.head || isPlace(r)))); if (lines.some(r => !r.head)) return lines;
  if (busy) return [...lines, { id: 'searching', name: 'Searching', head: true }];
  return [...lines, ...lines.length ? [] : [{ id: 'nothing', name: 'Nothing like that', head: true } as Row], ...grouped(near.filter(isPlace).slice(0, 3).map(r => ({ ...r, group: 'Nearest' })))];
}
