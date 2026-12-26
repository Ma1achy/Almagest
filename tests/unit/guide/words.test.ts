import { describe, expect, it } from 'vitest';
import { designed, type Designed } from '../../../src/guide/designed';
import dark from '../../../src/guide/designs/dark-basin.json';
import { universeGuide, KINDS } from '../../../src/guide/layers/universe';
import { faults } from '../../../src/guide/record';
import { BANK, CAUSED } from '../../../src/guide/text/bank';
import { fill, writer } from '../../../src/guide/text/maker';
import * as N from '../../../src/guide/text/numbers';
import { make, text, universe, voices } from './before';

const all = make().flatMap(s => s.guides);

describe('guides of five systems', () => {
  it('are what the branch made of the same systems, record and every sentence', () => { for (const s of make()) expect(s.is).toEqual(s.was); const u = universe(); expect(u.is).toEqual(u.was); });
  it('have every layer and hold together', () => { expect(new Set(all.map(g => g.layer))).toEqual(new Set(['system', 'world', 'life', 'people'])); for (const g of [...all, universeGuide()]) expect(faults(g)).toEqual([]); });
  it('are the same again, record and words', () => { const again = make().flatMap(s => s.guides); expect(JSON.stringify(again)).toBe(JSON.stringify(all)); for (const v of voices) expect(JSON.stringify(again.map(g => text(g, v)))).toBe(JSON.stringify(all.map(g => text(g, v)))); });
  it('say the same whichever page is asked first', () => { for (const g of all.slice(0, 12)) { const a = writer(g), b = writer(g), ids = g.pages.map(p => p.id); const back = [...ids].reverse().map(i => b.page(i)).reverse(); expect(back).toEqual(ids.map(i => a.page(i))); } });
  it('have words for every fact and every cause', () => { for (const g of all) for (const p of g.pages) for (const f of p.facts) { const b = BANK[f.key]; expect(b, f.key).toBeDefined(); expect([...b!.v ?? [], ...b!.s ?? []].some(s => fill(s, f.v) !== null), `${f.key} ${JSON.stringify(f.v)}`).toBe(true); expect(b!.l.some(s => fill(s, f.v) !== null), `log ${f.key}`).toBe(true); if (f.why) expect(CAUSED[`${f.key}+${f.why.key}`]?.some(s => fill(s, { ...f.v, ...f.why!.v }) !== null), `${f.key}+${f.why.key}`).toBe(true); } });
  it('write clean sentences that name their facts', () => { for (const v of voices) for (const g of all) text(g, v).forEach((parts, i) => { expect(parts.length).toBeGreaterThan(0); for (const q of parts) { expect(q.text).toMatch(/^[A-Z0-9][^{}[\]]*[.]$/); expect(q.text).not.toMatch(/undefined|NaN|\s{2}|\s[.,]|\.\.|—/); expect(q.from.length).toBeGreaterThan(0); for (const k of q.from) expect(g.pages[i]!.facts.some(f => f.key === k && f.needs === q.needs)).toBe(true); } }); });
  it('hold every number they say', () => {
    // A number in digits must be one of the page's values in some form; a few shapes compare with the Earth, and say so.
    for (const g of all.filter(q => q.layer === 'world' || q.layer === 'life')) for (const [i, parts] of text(g, 'log').entries()) for (const q of parts) { const f = g.pages[i]!.facts.filter(x => q.from.includes(x.key)); const said = BANK[f[0]!.key]!.l.map(s => fill(s, f[0]!.v)); expect(said.some(s => s !== null && q.text.includes(s)), q.text).toBe(true); }
  });
  it('seldom repeat themselves inside a guide', () => { let twice = 0, n = 0; for (const g of all) { const first = text(g, 'naturalist').map(p => p[0]!.text); n += first.length; twice += first.length - new Set(first).size; } expect(twice / n).toBeLessThan(0.02); });
  it('never hint at what hides', () => { const hidden = all.flatMap(g => g.pages).filter(p => p.hides); expect(hidden.length).toBeGreaterThan(0); for (const p of hidden) { expect(p.hints ?? []).toEqual([]); expect(p.rule.proof?.length).toBeGreaterThan(0); } });
});
describe('the universe', () => {
  it('has a source for every sentence, and never invents', () => { const g = universeGuide(); expect(g.pages.length).toBe(KINDS.length); for (const p of g.pages) { expect(p.truth).toBe('known'); expect(p.facts).toEqual([]); for (const l of p.lines!) expect(l.source).toMatch(/^https:\/\//); } });
});
describe('a guide written by hand', () => {
  it('is the same kind of thing as a generated one', () => { const g = designed(dark as unknown as Designed), w = writer(g), k = w.page('design/dark-basin/l/knocker'); expect(k[0]!.text).toBe('Its plates are stone, grown one over the other.'); expect(k.map(q => q.needs)).toContain('sound'); expect(g.pages[0]!.hides).toBe(true); });
  it('is told what is wrong with it', () => { const bad = structuredClone(dark) as unknown as Designed; bad.pages[0]!.facts!.push({ key: 'wears-a-hat' }); bad.pages[0]!.hints = ['Look behind the third boulder.']; expect(() => designed(bad)).toThrow(/wears-a-hat[\s\S]*hides has a hint/); });
});
describe('numbers', () => {
  it('are said as a person says them', () => { expect([N.len(1234), N.len(2.34), N.len(0.31), N.mass(0.083), N.mass(2100), N.time(41), N.years(1.4e9), N.degrees(-40.2), N.degrees(1), N.num(8.03), N.num(1490), N.num(0.5)]).toEqual(['1200 metres', '2.3 metres', '31 centimetres', '83 grams', '2.1 tonnes', '41 hours', '1.4 billion years', '40 degrees below zero', 'one degree', 'eight', '1500', '0.5']); });
  it('keep two figures', () => { for (let x = 1e-6; x < 1e13; x *= 1.37) expect(Math.abs(N.two(x) / x - 1)).toBeLessThan(0.051); });
});
