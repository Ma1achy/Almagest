import { expect, it } from 'vitest';
import type { Zone } from '../../../src/ui/paint';
import { Dots, type Box } from '../../../src/ui/screen';
import { drawField, drawSlide, drawSorts, laid, wideOf, type Chip } from '../../../src/ui/tag-draw';

const chip = (name: string, more: Partial<Chip> = {}): Chip => ({ id: name, name, ...more }), WORDS = ['Planet', 'Star', 'Galaxy', 'Rings', 'Plants', 'Two suns', 'Nebula', 'Visited'].map(n => chip(n));
const hand = () => { const log: string[] = []; return { log, press: (id: string) => { log.push(id); }, deny: (id: string) => { log.push('not ' + id); } }; };
const inside = (z: Zone[], b: Box) => z.every(q => q.x >= b.x - 3 && q.x + q.w <= b.x + b.w + 3 && q.y >= b.y - 9 && q.y + q.h <= b.y + b.h + 9);

it('leaves no single word in the last line, and keeps to its lines', () => {
  for (let most = 90; most < 400; most += 7) { const l = laid(WORDS, most, 3); expect(l.length).toBeLessThanOrEqual(3); if (l.length > 1 && l[l.length - 2]!.length > 1) expect(l[l.length - 1]!.length).toBeGreaterThan(1); for (const r of l) expect(r.reduce((a, c) => a + wideOf(c) + 5, -5)).toBeLessThanOrEqual(most); }
});
it('presses, and denies by a held press', () => {
  const d = new Dots(300, 60), z: Zone[] = [], h = hand(); drawField(d, [chip('Planet', { on: true }), chip('Hot', { not: true })], 'ri', 290, 20, 280, z, h, 'Find'); const by = (id: string) => z.find(q => q.id === 'tag-' + id) as Zone & { held(): void };
  by('Planet').act(); by('Hot').held(); expect(h.log).toEqual(['Planet', 'not Hot']); expect(by('Hot').label).toBe('not Hot, take off'); const f = z.find(q => q.field)!; expect(f.field!.text).toBe('ri');
  // The field to type in does not lie over a chip.
  for (const id of ['Planet', 'Hot']) expect(by(id).x + by(id).w).toBeLessThanOrEqual(f.x + 3);
});
it('holds as many chosen words as there is room for, the last ones first', () => {
  const d = new Dots(240, 60), z: Zone[] = []; drawField(d, WORDS.map(c => ({ ...c, on: true })), 'long words that are typed', 232, 20, 220, z, hand(), 'Find'); const shown = z.filter(q => q.id.startsWith('tag-')); expect(shown.length).toBeLessThan(WORDS.length); expect(shown[shown.length - 1]!.id).toBe('tag-Visited'); expect(inside(z, { x: 12, y: 20, w: 220, h: 22 })).toBe(true);
});
it('slides one line between its ends', () => {
  const box = { x: 10, y: 20, w: 150, h: 27 }, at = (from: number) => { const z: Zone[] = []; return { from: drawSlide(new Dots(170, 60), WORDS, box, from, z, hand()), z }; }; expect(at(-50).from).toBe(0); expect(at(0).z[0]!.id).toBe('tag-Planet'); const end = at(1e6); expect(end.from).toBeGreaterThan(0); expect(end.from).toBeLessThan(1000); expect(end.z[end.z.length - 1]!.id).toBe('tag-Visited');
  for (let k = 0; k < end.from; k += 9) { const s = at(k); expect(s.z.length).toBeGreaterThan(0); expect(inside(s.z, box)).toBe(true); expect(s.z.every(q => q.h === 27)).toBe(true); }
});
it('lays the sorts in columns that stay in their box, and says what found no room', () => {
  const sorts = ['Kind', 'Form', 'Has', 'Star', 'Life', 'Conditions', 'Mine'].map(name => ({ name, chips: WORDS }));
  for (const [w, h] of [[640, 330], [400, 300], [220, 460], [400, 150]] as const) { const box = { x: 8, y: 10, w, h }, z: Zone[] = [], left = drawSorts(new Dots(w + 16, h + 20), sorts, box, z, hand()); expect(inside(z, box), `${w} by ${h}`).toBe(true); expect(z.length).toBe((sorts.length - left.length) * WORDS.length); if (w === 640) expect(left).toEqual([]); }
});
