import { describe, expect, it } from 'vitest';
import { Book, check, type Store } from '../../../src/guide/keep';
import { leaf, leaves } from '../../../src/guide/open';
import type { Guide, Page } from '../../../src/guide/record';
import type { Picture, Sight } from '../../../src/guide/seen';
import { fact } from '../../../src/guide/record';

const box = (): Store & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, get: k => m.get(k) ?? null, set: (k, v) => void m.set(k, v) }; };
const page = (id: string, size: number, more: Partial<Page> = {}): Page => ({ id, layer: 'life', kind: 'grazer', group: 'g', name: `The ${id}`, truth: 'made', facts: [fact('weighs', { kg: 100, biggest: 0 }), fact('warm-body', { c: 3 }, 0, 'infrared')], rule: { across: 0.05 }, hints: ['Tracks.'], size, seed: { hi: 3, lo: id.length }, ...more });
const g: Guide = { id: 'w/l', layer: 'life', title: 't', version: 1, seed: { hi: 1, lo: 1 }, pages: [page('a', 2), page('bb', 6), page('stone', 1, { hides: true, hints: [], rule: { across: 0.05, proof: ['sound'] } })] };
const sight = (id: string, q: Partial<Sight> = {}): Sight => ({ id, pixels: 9000, across: 150, whole: 10000, blur: 1, light: 0.4, signal: 30, distance: 10, ...q });
const pic = (id: string, sights: Sight[], q: Partial<Picture> = {}): Picture => ({ id, time: 7n, band: 'visible', width: 1600, height: 1000, span: 0, sights, ...q });

describe('the book', () => {
  it('opens once, then adds only what is new', () => {
    const b = new Book(box(), '1'); expect(b.take(pic('p1', [sight('a')]), [g])).toMatchObject([{ page: 'a', opened: true, learned: ['plain'] }]);
    expect(b.take(pic('p2', [sight('a')]), [g])).toEqual([]); expect(b.take(pic('p3', [sight('a')], { band: 'infrared' }), [g])).toMatchObject([{ opened: false, learned: ['infrared'] }]);
    expect(b.find('w/l', 'a')).toMatchObject({ plate: 'p1', at: '7' }); expect(b.take(pic('p4', [sight('a', { across: 580, pixels: 10000 })]), [g])).toMatchObject([{ better: false, learned: ['near'] }].map(({ learned }) => ({ learned })));
  });
  it('is quiet and empty when off', () => { const b = new Book(box(), '1'); b.set({ on: false }); expect(b.take(pic('p', [sight('a')]), [g])).toEqual([]); expect(b.find('w/l', 'a')).toBeUndefined(); });
  it('never lets on that something hides', () => {
    const b = new Book(box(), '1'); for (const empty of ['none', 'blank', 'hint'] as const) { b.set({ empty }); expect(leaf(g, g.pages[2]!, b)).toBeNull(); }
    expect(b.take(pic('p', [sight('stone')]), [g])).toEqual([]); expect(leaves(g, b).length).toBe(2);
    expect(b.take(pic('p', [sight('stone')], { band: 'sound' }), [g])).toMatchObject([{ page: 'stone', opened: true }]); expect(leaves(g, b).length).toBe(3);
  });
  it('gives hints only when asked', () => { const b = new Book(box(), '1'); expect(leaf(g, g.pages[0]!, b)).toEqual({ state: 'empty', group: 'g', hint: null }); b.set({ empty: 'hint' }); expect(leaf(g, g.pages[0]!, b)).toEqual({ state: 'empty', group: 'g', hint: 'Tracks.' }); b.set({ empty: 'none' }); expect(leaf(g, g.pages[0]!, b)).toBeNull(); });
  it('marks a friend\'s picture as theirs until one takes it oneself', () => {
    const b = new Book(box(), '1'); b.take(pic('f', [sight('a')], { band: 'visible' }), [g], { theirs: true }); expect(b.find('w/l', 'a')).toMatchObject({ theirs: true, plate: 'f' });
    expect(b.take(pic('m', [sight('a')]), [g])).toMatchObject([{ opened: true }]); expect(b.find('w/l', 'a')!.theirs).toBeUndefined(); expect(b.find('w/l', 'a')!.plate).toBe('m');
  });
  it('sets a new thing beside one already found', () => { const b = new Book(box(), '1'); b.take(pic('1', [sight('a')]), [g]); b.take(pic('2', [sight('bb')]), [g]); const l = leaf(g, g.pages[1]!, b)!; expect(l.state === 'found' && l.shown.beside).toBe('It is three times the size of the a.'); });
  it('lasts, goes out and comes back', () => {
    const s = box(), b = new Book(s, '1'); b.take(pic('1', [sight('a')]), [g]); b.note('w/l', 'a', 'by the lake'); expect(new Book(s, '1').find('w/l', 'a')).toMatchObject({ note: 'by the lake' });
    const c = new Book(box(), '1'); c.take(pic('9', [sight('bb')], { band: 'infrared' }), [g]); expect(c.import(b.export())).toEqual({ ok: true, value: 1 }); expect(c.find('w/l', 'a')!.note).toBe('by the lake'); expect(c.find('w/l', 'bb')).toBeDefined(); expect(new Book(box(), '2').import(b.export())).toEqual({ ok: false, error: { kind: 'universe', seed: '1' } });
  });
  it('keeps finds when the record changes', () => { const s = box(), b = new Book(s, '1'); b.take(pic('1', [sight('a')]), [g]); const next = { ...g, version: 2, pages: [page('bb', 6), page('c', 1)] }; expect(b.lost(next)).toMatchObject([['a', { name: 'The a' }]]); });
  it('refuses files that are not guides', () => { for (const t of [null, 3, [], {}, { format: 2 }, { format: 1, seed: '1', finds: { a: { b: { name: 'x', kind: 'y', got: 99999, at: '1', plate: '' } } } }, { format: 1, seed: '1', finds: { a: { b: { name: 'x', kind: 'y', got: 1, at: '<b>', plate: '' } } } }]) expect(check(t)).toMatchObject({ ok: false, error: { kind: 'invalid' } }); const s = box(); s.set('rosse.guide.1', '{broken'); expect(new Book(s, '1').settings.on).toBe(true); expect(s.get('rosse.guide.1.broken')).toBe('{broken'); });
});
