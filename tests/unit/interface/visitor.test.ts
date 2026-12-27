import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../../../src/ui/controls/actions';
import type { Digicam } from '../../../src/ui/digicam';
import { png, rig } from './rig';

/** One fixed string of chances: the same visitor each time. */
function chance(seed: number) { let s = seed; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const words = (m: Digicam) => [...m.rows().flatMap(r => [r.name, r.text ?? '']), ...m.state(), m.told?.text ?? '', ...(m.engine ? [m.engine.name(), ...m.engine.facts(), ...m.engine.sizes().flat(), m.engine.time().text] : [])].join('|');

describe('a visitor who presses anything', () => {
  for (const [w, h, seed] of [[720, 450, 1], [756, 473, 2], [234, 506, 3], [506, 234, 4], [960, 600, 5], [378, 236, 6]] as const) it(`never breaks it at ${w} by ${h}`, () => {
    const r = chance(seed), g = rig(w, h), { m, engine } = g, trail: string[] = [];
    const pick = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
    m.attach(engine);
    for (let i = 0; i < 700; i++) {
      const laid = g.draw(), did = r(), say = (x: string) => { trail.push(x); if (trail.length > 14) trail.shift(); };
      try {
        if (did < .45 && laid.zones.length) { const z = pick(laid.zones); say(z.id); if (z.slide) z.slide(r(), r(), r() < .5); else z.act(); if (z.field) m.typed(pick(['12', 'wor', '10 20 3 km', 'x', '-4e9', '1 June 2030', '', 'spiral'])); }
        else if (did < .7) { const a = pick(ACTIONS); say(a.id); m.act(a.id); }
        else if (did < .9) { const k = pick(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Delete', 'Digit3', 'KeyQ', 'F5', 'Backspace', 'pad:4&pad:0', 'pad:2']); say(k); if (k === 'Digit3') m.digit('3'); else g.hold(k); }
        else if (did < .95) { say('point'); m.pick([r() * 1440, r() * 900]); engine.look(r() * 90 - 45, r() * 90 - 45, r() < .3); engine.approach(r() * 2 - 1); }
        else { say('time'); g.run(r() * 3, { forward: r() * 2 - 1, right: r() * 2 - 1, roll: r() < .3 ? 1 : 0 }); }
        const after = g.draw();
        expect(words(m)).not.toMatch(/NaN|undefined|Infinity|null|\[object/);
        expect(after.zones.length).toBeGreaterThan(0);
        for (const z of after.zones) { expect(z.x + z.w > 0 && z.y + z.h > 0 && z.x < w && z.y < h, z.id + ` at ${z.x},${z.y}`).toBe(true); expect(z.label.trim(), z.id).not.toBe(''); }
        const c = engine.session.camera;
        expect([...(c.flyPos ?? []), ...(c.flyQuat ?? []), ...c.panGal, c.zoom].every(Number.isFinite), 'the eye').toBe(true);
      } catch (e) { throw new Error(`Step ${i}, after ${trail.join(' > ')}: ${(e as Error).message}`, { cause: e }); }
    }
    if (m.hidden) m.wake();
    for (let i = 0; i < 30 && m.awake; i++) { m.esc(); g.run(20); }
    if (m.outside) expect(m.page?.id).toBe('menu'); else expect(m.awake || !!m.page).toBe(false);
  }, 300000);
});

it('keeps every list clear of the wheel, its signs and the bottom line', () => {
  for (const [w, h] of [[720, 450], [960, 600], [234, 506], [378, 236], [506, 234], [640, 340], [400, 330]] as const) {
    const g = rig(w, h), { m } = g;
    m.attach(g.engine); m.wake(); g.engine.film.useFilm(g.session, 'portra');
    const clear = (what: string) => {
      const z = g.draw().zones, fixed = z.filter(x => /^(mode|tool|pad|line)-/.test(x.id)), lists = z.filter(x => /^(row|meter|quick|strip|value|tab|pass|gauge)/.test(x.id));
      // Keys at their places are no list: the lines at the left end before the bottom line begins.
      if (what.startsWith('keys') && m.lettered(w, h)) {
        expect(lists).toEqual([]); const from = Math.min(...fixed.map(x => x.x)) - 4;
        for (let y = h - 70; y < h; y++) for (let x = from - 4; x < from; x++) expect(g.dots.data[y * w + x], `${what} at ${w} by ${h}: dot ${x}, ${y}`).toBe(0);
        return;
      }
      expect(lists.length, what).toBeGreaterThan(0);
      // The room to press may touch; what is drawn may not.
      for (const a of lists) for (const b of fixed) expect(a.x + 3 < b.x + b.w - 3 && b.x + 3 < a.x + a.w - 3 && a.y + 4 < b.y + b.h - 4 && b.y + 4 < a.y + a.h - 4, `${what} at ${w} by ${h}: ${a.id} over ${b.id}`).toBe(false);
    };
    for (const id of ['edit', 'gear', 'settings', 'colours', 'path', 'keys', 'find', 'places'] as const) { m.open(id, id === 'places' ? { tab: 1 } : {}); clear(id); m.page!.row = m.rows().length - 1; clear(id + ', last'); }
    m.open('devices', { tab: 2 }); clear('films');
    // Nothing is cut by the edge: only the soft shade of the letters may reach it.
    expect([...g.dots.data.subarray(0, 2 * w)].every(c => c >>> 24 < 200), `the top row at ${w} by ${h}`).toBe(true);
    m.act('light'); clear('light'); m.act('camera'); clear('camera');
  }
});

// SHEETS=<folder>: every state as a picture, to be looked at.
it.runIf(!!process.env.SHEETS)('draws its states', () => {
  const dir = process.env.SHEETS!; mkdirSync(dir, { recursive: true });
  for (const [w, h, name] of [[720, 450, 'wide'], [234, 506, 'phone'], [378, 236, 'low'], [506, 234, 'flat']] as const) {
    const g = rig(w, h), { m, engine } = g, shot = (id: string) => { g.draw(); writeFileSync(join(dir, `${name}-${id}.png`), png(g.dots)); };
    m.begin(); m.hear({ step: 'load', done: 3e6, of: 3.9e6 }); shot('opening'); m.hear({ step: 'load', done: 1.3e6, of: 3.9e6, failed: { file: 'renderer-session.js', retry() {} } }); shot('opening-failed'); m.opened();
    m.attach(engine); shot('rest'); m.wake(); shot('orbit');
    for (const a of ['fly', 'light', 'camera', 'make', 'settings', 'places', 'find', 'keys', 'look', 'measure'] as const) { m.act(a); g.run(.2); shot(a); }
    for (const [k, to] of [[1, [[500, 560], [900, 380]]], [2, [[500, 300], [720, 520], [980, 420]]], [0, []]] as const) { m.measureBy(k); for (const p of to) m.point([p[0] * w * 2 / 1440, p[1] * h * 2 / 900]); shot('measure-' + k); }
    m.esc(); m.act('make'); m.press('right'); m.press('down'); m.press('right'); shot('changed'); m.tab(0, 1); shot('changes'); m.press('down'); m.press('set'); shot('change-off'); m.tab(0, 2); shot('seeds'); m.act('settings'); m.out.benchmark = { suites: [['quick', 'Quick'], ['full', 'Full']], run() {} }; for (const [i, t] of m.tabs().entries()) { m.tab(0, i); shot('settings-' + t); } m.tab(0, 0); m.press('down'); m.press('right'); shot('settings-Gamepad'); m.press('right'); m.move(2); shot('settings-Touch'); m.act('camera'); m.open('path'); m.move(1); shot('path'); m.erase(); shot('path-past'); m.erase(); m.open('stage', { slot: 'Exposure' }); shot('stage'); m.open('devices', { tab: 2 }); m.move(1); shot('films'); engine.session.obs.drawn = { mode: 'ink' }; m.open('gear'); shot('paper'); engine.session.obs.drawn = undefined; m.act('fly'); m.settings.marks = 2; shot('ball');
    m.act('map'); g.run(20); shot('map-galaxy'); m.act('map'); g.run(20);
    engine.loadScene('two-suns'); m.mode = 'orbit'; shot('suns'); { const t = engine.targets().find(x => x.at && x.id !== engine.nearest()!.id) ?? engine.targets().find(x => x.at); if (t) { m.wake(); m.pick(t.at!); shot('aim'); m.aim = null; } } m.act('look'); shot('suns-look'); m.esc(); m.act('fly'); shot('near-world'); m.mode = 'orbit'; m.act('look'); m.press('set'); shot('look-more'); m.esc(); m.act('fly'); engine.look(0, -330); g.run(.2, { forward: .2 }); shot('horizon'); engine.halt(); m.act('time'); shot('time'); m.act('time'); m.move(2); m.press('right'); shot('date'); m.closePage(); m.mode = 'time'; m.act('erase'); shot('before'); m.page = null; m.mode = 'orbit'; engine.land(); g.run(20); m.mode = 'fly'; shot('ground');
    m.act('map'); g.run(20); shot('map-world'); engine.toStep(1); g.run(20); shot('map-system'); m.press('right'); shot('map-pick'); m.act('map'); g.run(20);
    engine.loadScene('system:1719'); g.run(20); m.mode = 'orbit'; m.wake(); m.act('map'); g.run(20); engine.toStep(1); g.run(20); m.wake(); shot('map-made'); m.press('right'); m.press('right'); shot('map-made-pick'); m.act('map'); g.run(20); m.wake(); { const t = engine.targets().find(x => x.at && x.id !== engine.nearest()!.id) ?? engine.targets().find(x => x.at); if (t) { m.pick(t.at!); shot('aim-made'); m.aim = null; } }
    const view = engine.saved(); m.pictures = Array.from({ length: 11 }, (_, i) => ({ ...view, id: 11 - i, name: ['Spiral', 'Two suns', 'Ice world'][i % 3]!, when: 1.7e12 + i * 2e7, light: Array.from({ length: 24 }, (_, k) => Math.exp(-k / 6)) }));
    m.page = null; m.mode = 'orbit'; m.wake(); m.fresh = m.pictures[0]!; shot('fresh'); m.act('camera'); shot('taken'); m.mode = 'orbit'; m.fresh = null; m.act('places'); shot('album'); m.page!.sub = 1; shot('album-day'); m.view(m.pictures[1]!); shot('picture'); m.press('up'); shot('share'); m.page = null;
    m.universe ??= engine.universePage(m); engine.shelf.add({ name: 'Long night', seed: 819124411, start: 'spiral', last: { ...view, name: 'Two suns' } }); engine.shelf.add({ name: 'Winter', seed: 20713, start: 'void' }); m.pictures = m.pictures.map((p, i) => i < 3 ? { ...p, universe: 819124411 } : p); m.universe!.draft = { name: 'Winter', seed: 20713, words: '', start: 'spiral' };
    m.menu!.out(); shot('menu'); m.open('universe', {}, true); m.move(1); shot('universe-new'); m.open('universes'); m.press('down'); m.press('down'); shot('universe-saved'); m.press('set'); m.move(4); m.press('set'); shot('universe-one'); m.menu!.leave();
    m.fault = { text: 'This browser has no WebGPU. Safari 26, Chrome or Edge can show this.', retry() {} }; shot('fault');
  }
}, 300000);
