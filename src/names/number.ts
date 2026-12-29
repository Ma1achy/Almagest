import type { Address } from '../universe/interface';
import type { StarPlace } from '../universe/address';
import { digits, number, packGalaxy, packStar, SIGNS, unpackGalaxy, unpackStar } from './saving/pack';
import { isAddress, type Where } from './place/where';

function times(a: number, b: number) { let p = 0; for (; b; b >>= 1) { if (b & 1) p ^= a; a <<= 1; if (a & 32) a ^= 37; } return p; }
export function check(text: string): string {
  let sum = 0, w = 1;
  for (const c of text) { w = times(w, 2); const v = SIGNS.indexOf(c); sum ^= times(w, v >= 0 ? v : c === '-' ? 21 : c.charCodeAt(0) & 31); }
  return SIGNS[sum]!;
}
const groups = (s: string) => { const n = Math.max(1, Math.ceil(s.length / 4)), out: string[] = []; for (let i = 0, a = 0; i < n; i++) { const b = a + Math.ceil((s.length - a) / (n - i)); out.push(s.slice(a, b)); a = b; } return out.join(' '); };
const BODY = /^[A-Z]{1,6}(?:[dc]?\d{1,3}[a-p]?)?$/;
const moonCase = (body: string) => body.toUpperCase().replace(/(?<=\d)[A-P]$/, moon => moon.toLowerCase());
const minorCase = (body: string) => body.replace(/[DC](?=\d)/, kind => kind.toLowerCase());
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
  const c = m[1]!.toUpperCase(), raw = m[2]!.split('-').map(p => p.replace(/\s+/g, '')), sum = tidy(raw.pop()!), g = tidy(raw[0] ?? ''), s = raw[1] && tidy(raw[1]);
  if (!g || raw.length > (c === 'S' ? 3 : 1) || (c === 'S') !== !!s || raw.some(p => !p) || g.length > 60 || (s?.length ?? 0) > 20) return wrong('Not a whole number');
  const prefix = c + [g, ...s ? [s] : []].join('-'), body = raw[2] && moonCase(raw[2]);
  const signs = body ? [body, minorCase(body)] : [''];
  const b = signs.find(body => (!body || BODY.test(body)) && check(prefix + (body ? '-' + body : '')) === sum);
  if (b === undefined) return wrong('The last sign does not fit: a slip in typing');
  const packed = number(g);
  if (!packed.ok) return wrong('No such object');
  const galaxy = unpackGalaxy(packed.value);
  if (!galaxy.ok || digits(packGalaxy(galaxy.value)) !== g) return wrong('No such object');
  if (!s) return { galaxy: galaxy.value };
  const code = number(s);
  if (!code.ok) return wrong('No such object');
  const star = unpackStar(code.value);
  if (!star.ok || digits(packStar(star.value)) !== s) return wrong('No such object');
  return { galaxy: galaxy.value, star: star.value, ...b ? { body: b.replace(/(\d)([a-p])$/, '$1-$2') } : {} };
}
