/** The forms of the screen, and that a finger finds everything. */
import { describe, expect, it } from 'vitest';
import { ACTIONS, type ActionId } from '../../../src/controls/actions';
import { DEFAULTS } from '../../../src/controls/defaults';
import { formOf, frameOf, grown, type Hold } from '../../../src/ui/form';
import { MODES } from '../../../src/ui/digicam';
import { modeAt } from '../../../src/ui/paint';
import { SheetHand } from '../../../src/ui/sheet';
import { rig } from './rig';

const PHONE = (side: 'left' | 'right' = 'right'): Hold => ({ finger: 27, inset: { l: 0, t: 28, r: 0, b: 20 }, side }), SIDEWAYS = (side: 'left' | 'right' = 'right'): Hold => ({ finger: 27, inset: { l: 28, t: 0, r: 28, b: 13 }, side });
const SIZES = [['upright', 234, 507, PHONE()], ['left hand', 234, 507, PHONE('left')], ['own window', 242, 396, { ...PHONE(), inset: { l: 0, t: 0, r: 0, b: 0 } }], ['low', 507, 234, SIDEWAYS()], ['low, left hand', 507, 234, SIDEWAYS('left')]] as const;
const held = (w: number, h: number, hold: Hold, scene?: string) => { const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; if (scene) { r.engine.loadScene(scene); r.run(20); } r.m.hold = hold; r.m.hands.use('touch'); r.m.wake(); return r; };
type R = ReturnType<typeof held>;
const PAGES: [string, (r: R) => void][] = [['wheel', r => r.m.turn('orbit')], ['fly', r => r.m.turn('fly')], ['light', r => r.m.turn('light')], ['edit', r => r.m.turn('make')], ...[0, 1, 2, 3].map((i): [string, (r: R) => void] => ['settings ' + i, r => { r.m.act('settings'); r.m.tab(0, i); }]), ['places', r => r.m.act('places')], ['keys', r => r.m.act('keys')]];

it('knows a window, a phone and a phone on its side; a tablet by its shape', () => {
  expect([formOf(720, 450), formOf(234, 507), formOf(507, 234), formOf(547, 787, 30), formOf(547, 787)]).toEqual(['wide', 'upright', 'low', 'wide', 'wide']);
});
it('leaves the wide frame as it was', () => { const f = frameOf(720, 450); expect([f.cx, f.cy, f.right, f.edge, f.top, f.bottom, f.pitch, f.sheet, f.line.y, f.line.to]).toEqual([664, 394, 675, 675, 99, 332, 18, null, 419, 598]); });
describe('on a phone', () => {
  for (const [name, w, h, hold] of SIZES) it(`${name}: everything to press has room, stands inside the edges and covers nothing else`, () => {
    for (const [page, go] of PAGES) {
      const r = held(w, h, hold, page === 'fly' ? 'system:1719' : undefined); go(r); r.m.told = null; const z = r.draw().zones, i = hold.inset; expect(z.length, page).toBeGreaterThan(2);
      for (const q of z) {
        const id = `${name}, ${page}, ${q.id}`;
        expect(Math.min(q.w, q.h), id).toBeGreaterThanOrEqual(q.id.startsWith('scroll') ? 9 : q.id === 'gauge' ? 14 : 20); expect(q.y + q.h, id).toBeLessThanOrEqual(h - i.b + 3); expect(q.y, id).toBeGreaterThanOrEqual(i.t - 2);
        for (const o of z) if (o !== q && !/^(box|gauge|scroll)/.test(q.id) && !/^(box|gauge|scroll)/.test(o.id)) { const x = Math.min(q.x + q.w, o.x + o.w) - Math.max(q.x, o.x), y = Math.min(q.y + q.h, o.y + o.h) - Math.max(q.y, o.y); expect(Math.min(x, y), `${id} and ${o.id}`).toBeLessThanOrEqual(5); }
      }
    }
  });
  it('says every word of the line: none falls off', () => {
    const r = held(234, 507, PHONE(), 'system:1719'); r.m.turn('orbit'); r.m.act('look'); r.m.wake(); r.m.told = null; const ids = r.draw().zones.map(z => z.id); for (const [d, [text, deed]] of Object.entries(r.m.duty())) if (text && deed) expect(ids).toContain('line-' + d); expect(ids).toContain('line-stopEsc');
    r.m.esc(); r.m.act('map'); r.run(20); r.m.wake(); r.m.told = null; expect(r.draw().zones.map(z => z.id)).toContain('line-map');
  });
  it('has a way back from every page', () => { for (const [name, w, h, hold] of SIZES) for (const [page, go] of PAGES.slice(3)) { const r = held(w, h, hold); go(r); const l = r.draw(); expect(l.sheet, name + page).toBeTruthy(); l.zones.find(z => z.id === 'sheet-back')!.act(); expect(r.m.page, name + page).toBeNull(); } });
  it('has no ground of its own: nothing but letters, signs and their outline is drawn', () => {
    for (const [name, w, h, hold] of SIZES) { const r = held(w, h, hold); r.m.act('settings'); r.m.tab(0, 1); r.draw(); expect(r.dots.data.filter(v => v).length / (w * h), name).toBeLessThan(.3); for (let y = 0; y < h; y++) { let run = 0; for (let x = 0; x < w; x++) { run = r.dots.data[y * w + x] ? run + 1 : 0; expect(run, `${name} row ${y}`).toBeLessThan(190); } } }
  });
  it('shows nothing but the line whose slider is held', () => { const r = held(234, 507, PHONE()); r.m.turn('make'); const id = 'meter-' + r.m.rows()[1]!.id; r.m.sliding = id; const z = r.draw().zones.map(q => q.id); expect(z).toEqual(['row-' + r.m.rows()[1]!.id, id]); });
  it('knows the mode under a thumb', () => { const r = held(234, 507, PHONE()); r.m.turn('orbit'); expect([modeAt(r.m, 0, -40), modeAt(r.m, 40, 0), modeAt(r.m, 0, 40), modeAt(r.m, 3, 3)]).toEqual([0, 2, 4, null]); r.m.turn('light'); expect(modeAt(r.m, 0, -40)).toBe(MODES.findIndex(x => x[0] === 'light')); });
  it('slides a strip of a page sideways, and lets it run on', () => {
    const r = held(234, 507, PHONE()); r.m.act('settings'); const laid = r.draw(), s = laid.sheet!; let went = 0; laid.pulls = [{ box: { x: 0, y: s.box.y + 60, w: 234, h: 27 }, by: d => { went += d; } }]; const steps: ((now: number) => void)[] = [], hand = new SheetHand(r.m, () => laid, () => 1, () => {}, go => steps.push(go), () => {});
    expect(hand.begin(150, s.box.y + 70, 0)).toBe(true); expect(hand.move(146, s.box.y + 70, 10)).toBe(false); for (let i = 1; i <= 5; i++) hand.move(146 - 12 * i, s.box.y + 71, 10 + 16 * i); expect(went).toBeCloseTo(-64, 0); hand.end(100); expect(steps).toHaveLength(1); steps[0]!(110); expect(went).toBeLessThan(-66); expect(r.m.page?.id).toBe('settings');
  });
});
it('grows the small signs of a wide page to a finger, never into each other', () => {
  const r = rig(547, 787); r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); r.m.hands.use('touch'); r.m.turn('orbit'); const small = r.draw().zones, z = grown(small, 30);
  expect(z.filter(q => q.id.startsWith('mode-')).every(q => q.w >= 24 && q.h >= 24)).toBe(true);
  const over = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  z.forEach((q, i) => z.forEach((o, j) => { if (j > i) expect(over(q, o), q.id + ' ' + o.id).toBeLessThanOrEqual(Math.max(0, over(small[i]!, small[j]!)) + 8); }));
});
/** Signs and words by which a finger comes to an action that has no gesture. */
const SIGN: Partial<Record<ActionId, string>> = { rise: 'rise-up', orbit: 'mode-orbit', fly: 'mode-fly', walk: 'mode-walk', time: 'mode-time', light: 'mode-light', make: 'mode-make', camera: 'mode-camera', settings: 'mode-settings', shutter: 'tool-shutter', places: 'tool-places', find: 'tool-find', measure: 'tool-measure', map: 'tool-map', wave: 'gauge', accept: 'pad-set', back: 'sheet-back' };
/** Each of these can be given a gesture under Settings, Controls, Touch, and has no other way by touch yet. */
const BY_GESTURE = 'roll glance fast cruise stop level lock wheel ring save maps torch night marks bookmark new link hide numbers engine graph stages bench views report record before undo redo zoom up down left right tabBack tabNext erase several jump'.split(' ');
it('has a way by touch for every action, or it is on the list of those that wait', () => {
  const r = held(234, 507, PHONE(), 'system:1719'), ids = new Set<string>(), look = () => { r.m.told = null; for (const z of r.draw().zones) ids.add(z.id); };
  for (const go of ['orbit', 'fly', 'light', 'settings'] as const) { r.m.turn(go); look(); } for (const [id, sign] of Object.entries(SIGN)) expect(ids, id).toContain(sign);
  expect(ACTIONS.filter(a => !['', ':whole', ':-', ':+'].some(e => DEFAULTS[a.id + e]?.touch) && !SIGN[a.id]).map(a => a.id).filter(id => !BY_GESTURE.includes(id))).toEqual([]);
});
