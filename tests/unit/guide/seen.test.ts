import { describe, expect, it } from 'vitest';
import type { Page } from '../../../src/guide/record';
import { counts, FAIR, learned, readings, type Picture, type Sight } from '../../../src/guide/seen';

const page: Page = { id: 'a', layer: 'life', kind: 'grazer', group: '', name: 'Horned Mower', truth: 'made', facts: [], rule: { across: 0.06 }, moment: { doing: 'moult', say: '' }, size: 2, seed: { hi: 1, lo: 2 } };
const s: Sight = { id: 'a', pixels: 20000, across: 200, whole: 24000, blur: 3, light: 0.4, signal: 50, distance: 20 };
const p: Picture = { id: 'p', time: 0n, band: 'visible', width: 1600, height: 1000, span: 0.01, sights: [s] };
const why = (q: Partial<Sight>, pic: Partial<Picture> = {}, rule: Partial<Page['rule']> = {}) => { const v = counts({ ...page, rule: { ...page.rule, ...rule } }, { ...s, ...q }, { ...p, ...pic }); return v.ok ? 'ok' : v.why; };
describe('when a picture counts', () => {
  it('takes what a person would call a picture of it', () => { expect(why({})).toBe('ok'); expect(why({ pixels: 9000 })).toBe('ok'); });
  it('says what was wrong', () => { expect(why({ across: 50 })).toBe('too small'); expect(why({ pixels: 7000 })).toBe('behind something'); expect(why({ blur: 60 })).toBe('not sharp'); expect(why({ light: 0.002, signal: 3 })).toBe('too dark'); expect(why({ light: 1 })).toBe('too bright'); expect(why({}, {}, { doing: 'flare' })).toBe('wrong moment'); expect(why({}, {}, { bands: ['radio'] })).toBe('not in this band'); });
  it('does not depend on how many pixels the screen has', () => { for (const k of [0.5, 1, 2, 4]) for (const across of [50, 70, 200]) expect(why({ across: across * k, pixels: 8000 * k * k, whole: 9000 * k * k, blur: 3 * k }, { height: 1000 * k })).toBe(why({ across, pixels: 8000, whole: 9000 })); });
  it('judges a point by its light alone', () => { expect(why({ pixels: 4, across: 2, signal: 6 }, {}, { across: 0, point: true })).toBe('ok'); expect(why({ pixels: 4, across: 2, signal: FAIR.signal - 1 }, {}, { across: 0, point: true })).toBe('too dark'); });
});
describe('what it teaches', () => {
  const got = (q: Partial<Sight>, pic: Partial<Picture> = {}, more = {}) => readings(page, { ...s, ...q }, { ...p, ...pic }, more).sort().join(' ');
  it('only what it could show', () => {
    expect(got({})).toBe('plain'); expect(got({ across: 500 })).toBe('near plain'); expect(got({}, { band: 'infrared' })).toBe('infrared'); expect(got({ night: true })).toBe('night plain'); expect(got({ doing: ['moult'] })).toBe('moment plain'); expect(got({}, { measured: { a: ['size'] } })).toBe('measure plain'); expect(got({ across: 10 })).toBe('');
  });
  it('movement needs time: a long picture, or an earlier one', () => { expect(got({}, {}, { turnS: 8 })).toBe('plain'); expect(got({}, { span: 1 }, { turnS: 8 })).toBe('motion plain'); expect(got({}, { time: 5n << 32n }, { turnS: 8, before: [{ time: 0n, band: 'visible' }] })).toBe('motion plain'); });
  it('a scale needs a known neighbour as far away', () => { const o: Sight = { ...s, id: 'b', across: 60 }, at = (d: number, size: number | undefined) => got({}, { sights: [s, { ...o, distance: d }] }, { sizeOf: () => size }); expect(at(22, 1)).toBe('plain scale'); expect(at(90, 1)).toBe('plain'); expect(at(22, undefined)).toBe('plain'); expect(at(22, 900)).toBe('plain'); });
  it('says of a hidden living thing what it says of a stone: nothing', () => {
    const boulder: Page = { ...page, hides: true, rule: { across: 0.06, proof: ['motion', 'sound'] } };
    expect(learned(boulder, s, p)).toEqual([]); expect(learned(boulder, s, { ...p, band: 'infrared' })).toEqual([]);
    expect(learned(boulder, s, { ...p, span: 5 }, { turnS: 8 })).toContain('motion'); expect(learned(boulder, s, { ...p, band: 'sound' })).toEqual(['sound']);
    expect(learned(boulder, s, p, {}, true)).toEqual(['plain']);
  });
});
