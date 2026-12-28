import { childOf } from '../../../core/random/chain';
import type { Bases } from './design/bases';
import { sayFault } from './faults';
import type { DesignRecord } from './form';
import { escaped, FRAME } from './sketch/svg';
import { vary } from './design/vary';

export interface Sheet { readonly svg: string; readonly variants: readonly string[]; readonly refusals: readonly string[] }
const COLUMNS = 4, LABEL = 18;

export function sheetOf(original: DesignRecord, seed: number, count: number, howFar: number, bases: Bases): Sheet {
  const cells = [original], refusals: string[] = [];
  for (let i = 0; i < count; i++) {
    const made = vary(original, childOf(seed, 'species', i), howFar, bases);
    if (made.ok) cells.push(made.value); else refusals.push(sayFault(made.error));
  }
  const family = bases.familyOf(original), high = FRAME.height + LABEL, rows = Math.ceil(cells.length / COLUMNS);
  const drawn = cells.map((r, i) => `<g transform="translate(${i % COLUMNS * FRAME.width} ${Math.floor(i / COLUMNS) * high})"><text x="8" y="13" fill="#ccc" font-size="11">${escaped(i ? r.name : `Original: ${r.name}`)}</text><g transform="translate(0 ${LABEL})">${family.rough(r.body)}</g></g>`);
  const width = COLUMNS * FRAME.width, height = rows * high;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="sans-serif"><rect width="100%" height="100%" fill="#181818"/>${drawn.join('')}</svg>`, variants: cells.slice(1).map(r => r.id), refusals };
}
