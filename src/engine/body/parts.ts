import { PLACES, INNER, type Place, type TracePart } from './trace-part.gpu';
import tablesWgsl from './shaders/tables.wgsl?raw';
/** The one order of parts, whatever the order they are asked in. */
export const ORDER = ['small', 'birth', 'mirage', 'living', 'corona', 'novashell', 'sun', 'giant', 'star', 'gassy', 'rings', 'feeding', 'neutron', 'hole', 'close', 'sunview', 'towns', 'thingsun', 'thrown', 'aurora', 'zodiac', 'bent', 'gas', 'tilted', 'ringforms', 'mist', 'fume'] as const;
const rank = (p: TracePart) => { const i = (ORDER as readonly string[]).indexOf(p.id); if (i < 0) throw new Error(`The body trace knows no part "${p.id}"`); return i; };
/** The name of a set of parts. */
export const partsKey = (parts: readonly TracePart[]) => [...parts].sort((a, b) => rank(a) - rank(b)).map(p => p.id).join('+');

/** Of two such parts both are drawn or neither: without the second the first would leave out what the scene is about. */
const TOGETHER = [['living', 'gas'], ['rings', 'ringforms'], ['rings', 'tilted']] as const;
function* subsets(wanted: readonly TracePart[]) {
  for (let m = 1; m < 1 << wanted.length; m++) yield partsKey(wanted.filter((_, i) => m >> i & 1));
}

export function readyFor(wanted: readonly TracePart[], ready: (key: string) => boolean, keys: Iterable<string> = subsets(wanted), before: readonly TracePart[] = []): TracePart[] {
  if (ready(partsKey(wanted))) return [...wanted];
  let best: TracePart[] = [], score = -1, kept = -1;
  const has = (list: readonly TracePart[], id: string) => list.some(p => p.id === id);
  for (const key of keys) {
    const ids = key.split('+'), set = wanted.filter(p => ids.includes(p.id));
    if (set.length !== ids.length || !ready(key)) continue;
    if (TOGETHER.some(([a, b]) => has(wanted, b) && has(set, a) !== has(set, b))) continue;
    const same = set.filter(p => has(before, p.id)).length;
    const worth = set.reduce((a, x) => a + ORDER.length - rank(x), 0);
    if (same > kept || same === kept && (worth > score || worth === score && key < partsKey(best))) {
      best = set; score = worth; kept = same;
    }
  }
  return best;
}

const MARK = /^([ \t]*)\/\/ #place (\w+)\n/gm;
/** The trace with these parts in it. */
export function withParts(marked: string, parts: readonly TracePart[] = []): string {
  parts.forEach(rank);
  const sorted = [...parts].sort((a, b) => rank(a) - rank(b)), found = [...marked.matchAll(MARK)].map(m => m[2]!);
  if (new Set(sorted.map(p => p.id)).size !== sorted.length) throw new Error('A part stands in the body trace twice');
  for (const p of Object.keys(PLACES)) if (found.filter(f => f === p).length !== 1) throw new Error(`The body trace has ${found.filter(f => f === p).length} places "${p}"`);
  for (const f of found) if (!(f in PLACES)) throw new Error(`The body trace names a place "${f}" that nobody knows`);
  for (const p of sorted) for (const place of Object.keys(p.at)) if (!(place in PLACES || place in INNER)) throw new Error(`"${p.id}" asks for a place "${place}"`);
  const lines = (place: Place, indent: string) => sorted.flatMap(p => p.at[place]?.split('\n') ?? []).map(l => `${indent}${l}\n`).join('');
  let shaded = '';
  // The function after the place `light_at` gives a sun's light by itself; the one that all others call puts the parts on it.
  const out = marked.replace(MARK, (_, indent: string, place: Place) => {
    if (place !== 'light_at') return lines(place, indent);
    return (shaded = lines(place, '  ')) && '// #bare\n';
  }).replace(/\/\/ #bare\nfn light_at\(/, 'fn light_bare(');
  if (shaded && !out.includes('fn light_bare(')) throw new Error('The place "light_at" does not stand before that function');
  const inside = (text: string) => text.replace(MARK, (_, indent: string, place: string) => { if (!(place in INNER)) throw new Error(`A part names a place "${place}" that nobody knows`); return lines(place as Place, indent); });
  const all = [...shaded ? [`fn light_at(p: BodyPoint, src: u32) -> Lit {\n  var l = light_bare(p, src);\n${shaded}  return l;\n}`] : [], ...sorted.some(p => p.tables) ? [tablesWgsl] : [], ...[...new Set(sorted.flatMap(p => [...p.shares ?? [], p.module]))].map(inside)];
  // Two parts that never stand in one scene may share a binding: they declare it by the same line, which is kept once.
  const had = new Set<string>(), whole = all.join('\n').replace(/^@group\(0\) @binding\(\d+\) var[^;]*;\n/gm, l => had.has(l) ? '' : (had.add(l), l));
  return all.length ? `${out}\n${whole}` : out;
}
