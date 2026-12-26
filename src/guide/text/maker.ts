/**
 * Words from facts. A `Writer` is the one small door: another maker of text can be put behind it later without anything else changing.
 *
 * The words of a page are a function of the guide, the voice and the page: not of the order in which things were found. For that the whole
 * guide is written once in its own order, with a memory of the shapes, openings and joins just used; a page then shows the parts its
 * pictures have earned. No model, no network, the same letters on every machine.
 */
import { uniform, type Name } from '../../photometric/census/chance';
import type { Fact, Guide, Page, Reading, Value } from '../record';
import { READINGS } from '../record';
import { BANK, CAUSED, type Say } from './bank';
import * as N from './numbers';

export type VoiceId = 'naturalist' | 'log' | 'traveller';
export interface Voice { id: VoiceId; name: string; about: string; /** Most facts in the first paragraph. */ most: number; /** Chance of taking the traveller's shape where there is one. */ you: number; /** Bare notes, one after another. */ notes?: true; /** Weights of the ways to put two or three facts together. */ joins: Readonly<Record<Join, number>> }
export type Join = 'apart' | 'and' | 'three' | 'with last';
export const VOICES: Record<VoiceId, Voice> = {
  naturalist: { id: 'naturalist', name: 'Field naturalist', about: 'Looks first, then asks why.', most: 3, you: 0, joins: { apart: 1.4, and: 1, three: 0.25, 'with last': 0.4 } },
  log: { id: 'log', name: "Astronomer's log", about: 'Short notes, numbers first.', most: 4, you: 0, notes: true, joins: { apart: 1, and: 0, three: 0, 'with last': 0 } },
  traveller: { id: 'traveller', name: 'Traveller', about: 'Tells you where to stand.', most: 3, you: 0.8, joins: { apart: 2, and: 0.8, three: 0.2, 'with last': 0.3 } },
};
/** One part of a page's text, and the reading that earns it. `from`: the facts it says, for tests and for the curious. */
export interface Part { needs: Reading; text: string; from: readonly string[]; source?: string }
export interface Writer { page(id: string): readonly Part[]; /** A line that sets it beside something already photographed, or null. */ beside(id: string, other: Page): string | null }

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1), plural = (w: string) => /(s|x|sh|ch)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`;
const MARKS: Record<string, string> = { bars: 'dark bars', spots: 'spots', net: 'a net of thin lines', saddle: 'a dark saddle over the back', bands: 'bands right round', plain: 'no pattern' };
/** The forms a value can take: {x|form}. A capital first letter gives a capital. */
const FORM: Record<string, (x: number, v: Fact['v']) => string> = {
  num: N.num, len: N.len, km: x => N.len(x * 1000), mass: N.mass, tonnes: x => N.mass(x * 1000), time: N.time, days: x => N.time(x * 24), years: N.years, gyr: x => N.years(x * 1e9), secs: x => x < 90 ? `${N.num(x < 10 ? Math.round(x * 2) / 2 || 0.5 : Math.round(x))} ${x < 1.25 && x >= 0.75 ? 'second' : 'seconds'}` : N.time(x / 3600), degrees: N.degrees, times: N.times, share: N.share, pct: x => `${Math.round(x * 100)} %`, speed: N.speed, flow: N.flow, area: N.area, you: N.you, compass: N.compass,
  lat: x => N.place(x, 'north', 'south'), lon: x => N.place(x, 'east', 'west'), au: x => N.len(x * 1.495978707e11), mm: x => x >= 1000 ? N.len(x / 1000) : `${N.num(N.two(x))} millimetres`, heavyLike: x => N.heavyLike(x) ?? '', highLike: x => N.highLike(x) ?? '', less: x => x === 1 ? 'once' : `${N.num(x)} times`, over: x => x < 1.5 ? 'once' : x < 2.5 ? 'twice' : `${N.num(Math.floor(x))} times over`,
  beats: x => x < 0.67 ? `once in ${N.num(Math.round(1 / x))} seconds` : x < 1.25 ? 'once a second' : x < 1.75 ? 'three times in two seconds' : `${N.num(Math.round(x))} times a second`, others: x => x === 1 ? 'one other' : `${N.num(x)} others`,
};
/** Values worked out from the fact's own, for shapes that need another view of them. */
function more(v: Fact['v']): Record<string, Value> {
  const o: Record<string, Value> = { ...v }, n = (k: string) => typeof v[k] === 'number' ? v[k] as number : undefined, g = n('g'), days = n('days'), m = n('m'), suns = n('suns');
  if (g) { o.gg = g / 9.81; o.part = g / 9.81; o.drop = Math.sqrt(2 * 1.7 / g); o.jump = Math.round(10 * 9.81 / g) / 10; } if (days) o.fits = Math.round(365.25 / days); if (m) { o.over = m - 8849; o.like = N.highLike(m) ? 1 : 0; } if (suns) { o.inv = 1 / suns; o.earths = Math.round(suns * 109); }
  if (n('n') !== undefined) o.rest = n('n')! - 1; if (n('kg')) o.like = N.heavyLike(n('kg')!) ? 1 : 0; if (n('km2')) { o.each = 1 / n('km2')!; o.bel = n('km2')! / 30689; } if (n('earths') && n('km') === undefined) o.km = 12742 * n('earths')!; if (n('km')) o.walk = Math.round(n('km')! / 25); if (n('min')) o.hrs = n('min')! / 60; if (n('ms')) o.km3 = Math.round(1000 / n('ms')!); if (typeof v.cover === 'string') o.coat = v.cover === 'bare skin' ? `bare ${v.tone} skin` : `${v.tone} ${v.cover}`; if (days && n('hours') === undefined) o.hours = days * 24;
  return o;
}
function holds(cond: string, v: Record<string, Value>): boolean {
  return cond.split(',').every(c => { const q = /^(\w+)(>=|<=|=|!|<|>)(.+)$/.exec(c); if (!q) throw new Error(`Not a condition: ${c}`); const a = v[q[1]!], b = q[3]!; if (a === undefined) return false; if (typeof a === 'string') return q[2] === '=' ? a === b : q[2] === '!' ? a !== b : false; const n = Number(b); return Number.isNaN(n) ? q[2] === '!' : q[2] === '=' ? a === n : q[2] === '!' ? a !== n : q[2] === '<' ? a < n : q[2] === '>' ? a > n : q[2] === '<=' ? a <= n : a >= n; });
}
/** Fills a shape, or null when its condition does not hold. Pronouns stay as {it}, {It}, {its} for later. */
export function fill(shape: string, v0: Fact['v']): string | null {
  const v = more(v0), c = /^\[([^\]]+)\] /.exec(shape); if (c) { if (!holds(c[1]!, v)) return null; shape = shape.slice(c[0].length); }
  const out = shape.replace(/\{(\w+)(?:([|#])([\w ]+))?\}/g, (all, k: string, op?: string, f?: string) => {
    if (k === 'it' || k === 'It' || k === 'its') return all; const x = v[k]; if (x === undefined) throw new Error(`${shape}: no ${k}`);
    if (op === '#') return `${N.num(Number(x))} ${Number(x) === 1 ? f : plural(f!)}`; if (!op) return String(x);
    if (f === 'Cap') return cap(String(x)); if (f === 'marks' || f === 'Marks') { const t = MARKS[String(x)] ?? String(x); return f === 'Marks' ? cap(t) : t; }
    if (typeof x === 'string') return x; const low = f![0]!.toLowerCase() + f!.slice(1), form = FORM[f!] ?? FORM[low]; if (!form) throw new Error(`${shape}: no form ${f}`); const s = form(x, v0); return FORM[f!] ? s : cap(s);
  });
  return out.replace(/ {2,}/g, ' ').replace(/\b([Aa]) (?=[aeio]|eight|1[18]\b|8\d*\b)(?!one)/g, '$1n ');
}

interface Clause { fact: Fact; say: Say; /** Ready sentences that tell the fact with its cause. */ why: { id: string; text: string }[] | null }
/** What was used of late, each with the turn of its last use: least lately used goes first. */
class Memory {
  private at = new Map<string, number>(); private now = 0;
  rank(k: string) { const a = this.at.get(k); return a === undefined ? 0 : 1 / (1 + (this.now - a) / 40); }
  use(...k: string[]) { this.now++; for (const q of k) this.at.set(q, this.now); }
}
const opening = (s: string) => s.replace(/^\{It\}/, '§').split(' ').slice(0, 2).join(' ').toLowerCase().replace(/[.,:]/g, '');
/** Facts that make a sentence of their own: joined to others they would sound like a cause or a list. */
const ALONE = /^(act-|stands-empty|young|warm-body|cold-body|lies|fall-count|sun-flares|peak-pull|arch-pull|step|smoke|made-ago|town-moved|live-on|moon-of|ring-owner|leaf-tone|place)/;
/** Names that take a plural verb are never a subject. */
const manyName = (p: Page) => /s$/.test(p.name) && !/(Longshanks|Stilts)$/.test(p.name);

export function writer(g: Guide, voice: VoiceId = 'naturalist'): Writer {
  const V = VOICES[voice], mem = new Memory(), done = new Map<string, Part[]>(), byId = new Map(g.pages.map(p => [p.id, p])), /** How often each cause was told: three times in a guide is enough. */ causes = new Map<string, number>();
  /** The least used, with the seed to choose among equals. */
  const choose = <T>(list: readonly T[], key: (t: T) => string[], n: Name, lane: number, weight: (t: T) => number = () => 1): T | undefined => { let best: T | undefined, low = Infinity; list.forEach((t, i) => { const w = weight(t); if (!(w > 0)) return; const s = key(t).reduce((a, k) => a + mem.rank(k), 0) + (0.05 + 0.5 * uniform(n, lane + i)) / w; if (s < low) { low = s; best = t; } }); return best; };
  const shapes = (list: readonly string[] | undefined, f: Fact) => (list ?? []).map((s, i) => ({ id: `${f.key}/${s.slice(0, 24)}/${i}`, text: fill(s, f.v) })).filter((s): s is { id: string; text: string } => s.text !== null);
  const clause = (f: Fact): Clause => {
    const say = BANK[f.key]; if (!say) throw new Error(`The bank has no word for ${f.key}`); if (!f.why || V.notes) return { fact: f, say, why: null };
    const pair = `${f.key}+${f.why.key}`, told = causes.get(pair) ?? 0, list = shapes(CAUSED[pair], { ...f, key: pair, v: { ...f.v, ...f.why.v } }); if (told >= 3 || !list.length) return { fact: f, say, why: null };
    causes.set(pair, told + 1); return { fact: f, say, why: list };
  };

  /** Facts to sentences: `first` when nothing has been said of the thing yet. */
  function sentences(p: Page, list: Clause[], lane: number, first: boolean): string[] {
    const out: string[] = [], used = new Set<Clause>(); let named = !first; const n = p.seed;
    const subject = () => { if (named) return 'it'; named = true; const own = `this ${p.kind === 'kind' ? 'one' : p.kind === 'rings' ? 'ring' : p.kind === 'second sun' ? 'sun' : p.kind}`, ways = [.../^(highest|hottest|deepest|youngest|lone|only|edge|crater|neck|ice|coldest|longest|oldest|inland|broken|great|line|place|meeting)/.test(p.kind) && p.layer === 'world' ? [manyName(p) ? 'this place' : p.name.startsWith('The ') ? `the ${p.name.slice(4)}` : p.name] : [own], ...(manyName(p) ? [] : [p.name.startsWith('The ') ? `the ${p.name.slice(4)}` : p.layer === 'life' ? `the ${p.name}` : p.name]), 'it']; const w = choose(ways, s => [`subject ${s === 'it' ? 'it' : s === own ? 'this' : 'name'}`], n, lane + 90)!; mem.use(`subject ${w === 'it' ? 'it' : w === own ? 'this' : 'name'}`); return w; };
    const put = (s: string) => { let t = s; if (/\{it\}|\{It\}/i.test(t.split(/[.]/)[0]!) && !named) { const who = subject(); t = t.replace(/\{[iI]t\}/, m => m === '{It}' ? cap(who) : who); } t = t.replace(/\{It\}/g, 'It').replace(/\{it\}/g, 'it').replace(/\{its\}/g, 'its'); out.push(cap(t)); };
    const pick = (l: { id: string; text: string }[], k: number, open = true) => { const c = choose(l, s => [s.id, ...(open ? [`open ${opening(s.text)}`] : [])], n, lane + k); if (c) mem.use(c.id, ...(open ? [`open ${opening(c.text)}`] : [])); return c?.text; };
    list.forEach((c, i) => {
      if (used.has(c)) return; used.add(c); const k = 100 * (i + 1), f = c.fact;
      if (V.notes) { put(pick(shapes(c.say.l, f), k)!); return; }
      if (V.you && !(c.why && uniform(n, lane + k + 9) < 0.5) && uniform(n, lane + k + 7) < V.you) { const t = pick(shapes(c.say.t, f), k); if (t) { put(t); return; } }
      const verbs = shapes(c.say.v, f), whole = shapes(c.say.s, f);
      if (c.why) { put(pick(c.why, k)!); return; }
      const next = list.find(q => !used.has(q) && !q.why), v2 = next && shapes(next.say.v, next.fact), w2 = next && shapes(next.say.w, next.fact), simple = (t: string) => !/,| and |:| with /.test(t), third = next && list.find(q => q !== next && !used.has(q) && !q.why), v3 = third && shapes(third.say.v, third.fact), free = (...q: (Clause | undefined)[]) => q.every(o => o && !ALONE.test(o.fact.key));
      const can: Join[] = ['apart']; if (free(c, next) && verbs.some(q => simple(q.text)) && v2?.some(q => simple(q.text))) { can.push('and'); if (free(third) && v3!.some(q => simple(q.text))) can.push('three'); } if (w2?.length && /^(long|legs|grows-tall)$/.test(f.key) && free(c) && verbs.some(q => simple(q.text))) can.push('with last');
      const join = choose(can, j => [`join ${j}`], n, lane + k + 30, j => V.joins[j])!; mem.use(`join ${join}`);
      if (join !== 'apart') {
        used.add(next!);
        if (join === 'and') put(`{It} ${pick(verbs.filter(q => simple(q.text)), k, false)} and ${pick(v2!.filter(q => simple(q.text)), k + 40, false)}.`);
        else if (join === 'three') { used.add(third!); put(`{It} ${pick(verbs.filter(q => simple(q.text)), k, false)}, ${pick(v2!.filter(q => simple(q.text)), k + 40, false)} and ${pick(v3!.filter(q => simple(q.text)), k + 60, false)}.`); }
        else put(`{It} ${pick(verbs.filter(q => simple(q.text)), k, false)}, with ${pick(w2!, k + 40, false)}.`);
        return;
      }
      const own = pick([...whole, ...verbs.map(q => ({ ...q, text: `{It} ${q.text}.` }))], k); if (own) put(own);
    });
    return out;
  }
  function write(p: Page): Part[] {
    const parts: Part[] = [], hand = (r: Reading) => (p.lines ?? []).filter(l => (l.needs ?? 'plain') === r && (!l.voice || l.voice === voice));
    const facts = p.facts.map((f, i) => ({ f, i })).sort((a, b) => b.f.odd - a.f.odd || a.i - b.i).map(q => q.f);
    let said = false;
    for (const r of READINGS) {
      const lines = hand(r);
      // A hand-written page tells three things at first sight; others of the same kind come with the next pictures of it.
      if (p.truth === 'known') { lines.forEach((l, i) => parts.push({ needs: r, text: l.text, from: [`line ${i}`], ...(l.source && { source: l.source }) })); continue; }
      for (const l of lines) { parts.push({ needs: r, text: l.text, from: ['line'], ...(l.source && { source: l.source }) }); said = true; }
      // At first sight the few most telling facts; after that one for each reading, and a second only when it is out of the common.
      const mine = facts.filter(f => f.needs === r).filter((f, i) => r === 'plain' ? i < V.most - Math.min(2, lines.length) && (i < 2 || f.odd >= 0.15) : i === 0 || i === 1 && f.odd >= 0.42 && r !== 'sound'); if (!mine.length) continue;
      // What one sees, what it is, what follows.
      const order = mine.map(clause).sort((a, b) => a.say.p - b.say.p || b.fact.odd - a.fact.odd), s = sentences(p, order, 1000 * (READINGS.indexOf(r) + 1), !said); if (r === 'plain') said = true;
      parts.push({ needs: r, text: s.join(' '), from: mine.map(f => f.key) });
    }
    return parts;
  }
  const all = () => { if (!done.size) for (const p of g.pages) done.set(p.id, write(p)); };
  return {
    page(id) { all(); return done.get(id) ?? []; },
    beside(id, o) {
      const p = byId.get(id); if (!p?.size || !o.size || p.id === o.id) return null; const q = p.size / o.size; if (q > 200 || q < 0.005) return null;
      const who = manyName(o) || o.layer === 'life' ? (o.name.startsWith('The ') ? `the ${o.name.slice(4)}` : `the ${o.name}`) : o.name.startsWith('The ') ? `the ${o.name.slice(4)}` : o.name, x = q > 1 ? q : 1 / q;
      if (V.notes) return `Size against ${who}: ${N.num(N.two(q))}.`;
      if (x < 1.15) return `${who[0]!.toUpperCase() + who.slice(1)} is the same size.`; if (x < 1.75) return q > 1 ? `It is somewhat larger than ${who}.` : `It is somewhat smaller than ${who}.`;
      return q > 1 ? `It is ${N.times(q)} the size of ${who}.` : `${cap(who)} is ${N.times(x)} its size.`;
    },
  };
}
