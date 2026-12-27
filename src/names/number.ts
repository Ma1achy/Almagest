// Numbers a person can read out, with a last sign that checks the others.
//
//   UnG 3K7P M2QX-T                 a galaxy of the catalogue: the address itself, found from anywhere
//   UnS 3K7P M2QX-9R4T6WZ1A3K-A2c-H  a star in it, and a body: the star's cell and rank in the galaxy, found from anywhere too
//
// Spaces only help the eye. A body keeps its capitals. The universe's seed is not in it: a number means a place in one universe.
import type { Address } from '../universe/interface';
import type { StarPlace } from '../universe/address';
import { digits, number, packGalaxy, packStar, SIGNS, unpackGalaxy, unpackStar } from './saving/pack';
import { isAddress, type Where } from './place/where';

/** Product in the field of 32 elements. */
function times(a: number, b: number) { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a <<= 1; if (a & 32) a ^= 37; } return p; }
/** Each sign times its own power of 2: any one wrong sign and any two neighbours changed round are caught for certain, the rest 31 times in 32. */
export function check(text: string): string {
  let sum = 0, w = 1;
  for (const c of text) { w = times(w, 2); const v = SIGNS.indexOf(c); sum ^= times(w, v >= 0 ? v : c === '-' ? 21 : c.charCodeAt(0) & 31); }
  return SIGNS[sum]!;
}
const groups = (s: string) => { const n = Math.max(1, Math.ceil(s.length / 4)), out: string[] = []; for (let i = 0, a = 0; i < n; i++) { const b = a + Math.ceil((s.length - a) / (n - i)); out.push(s.slice(a, b)); a = b; } return out.join(' '); };
const BODY = /^[A-Z]{1,6}(?:[dc]?\d{1,3}[a-p]?)?$/;
/** Null for what lies in a built-in scene, and for a system that is no star of its galaxy: they have no address. */
export function numberOf(w: Pick<Where, 'galaxy' | 'body'> & { star?: { in?: StarPlace } }): string | null {
  if (!isAddress(w.galaxy) || w.star && !w.star.in) return null;
  const c = w.star ? 'S' : 'G', parts = [digits(packGalaxy(w.galaxy)), ...w.star ? [digits(packStar(w.star.in!))] : [], ...w.star && w.body ? [w.body.replace('-', '')] : []];
  if (parts[2] && !BODY.test(parts[2])) return null;
  return `Un${c} ${[groups(parts[0]!), ...parts.slice(1), check(c + parts.join('-'))].join('-')}`;
}
export type ReadNumber = { galaxy: Address; star?: StarPlace; body?: string } | { wrong: string };
const tidy = (s: string) => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
export const isNumber = (s: string) => /^\s*un\s?[gs][\s:]/i.test(s);
export function readNumber(text: string): ReadNumber {
  const m = /^\s*un\s?([gs])[\s:]+(.+?)[\s.,;]*$/i.exec(text.slice(0, 200).replace(/[\u2010-\u2015\u2212_]/g, '-')), wrong = (why: string) => ({ wrong: why });
  if (!m) return wrong('Not one of our numbers');
  const c = m[1]!.toUpperCase(), raw = m[2]!.split('-').map(p => p.replace(/\s+/g, '')), sum = tidy(raw.pop()!), g = tidy(raw[0] ?? ''), s = raw[1] && tidy(raw[1]), b = raw[2];
  if (!g || raw.length > (c === 'S' ? 3 : 1) || (c === 'S') !== !!s || raw.some(p => !p) || g.length > 60 || (s?.length ?? 0) > 20) return wrong('Not a whole number');
  if (check(c + [g, ...s ? [s] : [], ...b ? [b] : []].join('-')) !== sum) return wrong('The last sign does not fit: a slip in typing');
  try {
    const galaxy = unpackGalaxy(number(g)), star = s ? unpackStar(number(s)) : undefined;
    // The one way to write it.
    if (digits(packGalaxy(galaxy)) !== g || (star && digits(packStar(star)) !== s) || (b && !BODY.test(b))) return wrong('No such object');
    return { galaxy, ...star ? { star } : {}, ...b ? { body: b.replace(/(\d)([a-p])$/, '$1-$2') } : {} };
  } catch { return wrong('No such object'); }
}
