import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { KEPT } from '../../../src/app/measure/frame-numbers';
import type { Tools } from '../../../src/ui/digicam';
import { paintNumbers, roomFor, type Numbers } from '../../../src/ui/overlay';
import { Dots } from '../../../src/ui/screen';
import { frameOf } from '../../../src/ui/paint';
import { png, rig } from './rig';

function machine() {
  const r = rig(), shown: Tools[] = [], ran: string[] = [], said: string[] = [];
  r.m.out.numbers = t => { shown.push({ ...t }); }; r.m.out.report = async () => { said.push('report'); return true; }; r.m.out.record = () => { said.push('record'); return true; };
  r.m.out.benchmark = { suites: [['short', 'Short'], ['full', 'Full']], run: id => { ran.push(id); } };
  r.m.attach(r.engine); r.m.wake();
  return { ...r, shown, ran, said };
}
const row = (m: ReturnType<typeof machine>['m']) => m.rows()[m.page!.row]!;

for (const key of ['F3', 'Semicolon']) it(`${key} shows and hides the numbers, and with a letter does the rest, over the flight and in a list`, () => {
  const { m, hold, shown, said, ran } = machine();
  for (const at of ['fly', 'settings'] as const) {
    m.act(at); shown.length = said.length = 0;
    const mode = m.mode, tab = m.page?.tab;
    hold(key); expect(shown).toEqual([{ on: true, graph: true, stages: false }]);
    // A letter with it leaves the numbers on, and does not do what it does alone.
    hold(`${key}&KeyG`); expect(shown.at(-1)).toEqual({ on: true, graph: false, stages: false }); hold(`${key}&KeyG`);
    hold(`${key}&KeyP`); expect(shown.at(-1)).toEqual({ on: true, graph: true, stages: true }); hold(`${key}&KeyP`);
    hold(`${key}&KeyC`); hold(`${key}&KeyR`); expect(said).toEqual(['report', 'record']);
    expect(m.mode).toBe(mode); expect(m.page?.tab).toBe(tab); expect(shown).toHaveLength(5);
    hold(key); expect(shown.at(-1)!.on).toBe(false);
  }
  hold(`${key}&KeyH`); expect(m.page?.id).toBe('engine'); hold(`${key}&KeyH`); expect(m.page?.id).not.toBe('engine');
  hold(`${key}&KeyV`); expect(row(m).id).toBe('shaderDebugMode');
  m.act('back'); hold(`${key}&KeyB`); expect(row(m).id).toBe('bench-short'); expect(ran).toEqual([]);
});
it('asks once before a benchmark, and forgets the question when one goes elsewhere', () => {
  const { m, ran } = machine(); m.act('bench');
  m.press('set'); expect(ran).toEqual([]); expect(row(m).name).toBe('Start short now?');
  m.press('down'); m.press('up'); expect(row(m).name).toBe('Short'); m.press('set'); m.act('back'); m.act('bench'); expect(row(m).name).toBe('Short');
  m.press('set'); m.press('set'); expect(ran).toEqual(['short']);
});
it('opens for a finger or a gamepad by seven quick presses on the version, not by a few', () => {
  const { m, clock, press } = machine(), about = () => { m.act('settings'); m.tab(0, 3); };
  about(); for (let i = 0; i < 6; i++) press('row-about-1'); expect(m.page?.id).toBe('settings');
  clock.now += 5000; for (let i = 0; i < 6; i++) press('row-about-1'); expect(m.page?.id).toBe('settings');
  press('row-about-1'); expect(m.page?.id).toBe('engine');
  // One step back is where one came from.
  m.act('back'); expect(m.page?.id).toBe('settings');
  m.act('settings'); about(); m.press('down'); clock.now += 5000; for (let i = 0; i < 7; i++) m.press('set'); expect(m.page?.id).toBe('engine');
});
it('is nowhere in the settings or in Find', () => {
  const { m } = machine(); m.act('settings');
  const ids = m.tabs().flatMap((_, i) => { m.tab(0, i); return m.rows().map(r => r.id); });
  expect(ids.filter(x => /^(bench|tool)-|Octree|Debug|showAxes/.test(x))).toEqual([]);
  m.act('find'); for (const q of ['octree', 'benchmark', 'shader', 'numbers', 'report', 'axes']) { m.typed(q); expect(m.rows().filter(r => /^(bench|tool)-|Octree|Debug|showAxes|do-(numbers|engine|bench|report|record)/.test(r.id))).toEqual([]); }
  m.typed('quality'); expect(m.rows().some(r => r.id === 'qualityTier')).toBe(false);
});
it('draws clear of the wheel and the bottom line at every size, and leaves the errors standing where there is little room', () => {
  const gaps = Float32Array.from({ length: KEPT }, (_, i) => 16.7 + (i % 37 === 0 ? 40 : Math.sin(i) * 1.5)), work = gaps.map(x => Math.min(14, x * .5)), spike = Uint8Array.from(gaps, x => x > 40 ? 1 : 0);
  const numbers: Numbers = { beat: 16.7, times: { gaps, work, spike, head: 40, count: KEPT }, lines: [
    { text: '60 pictures a second, 16.7 ms' }, { text: 'Slowest 1 % 56.7 ms, longest 56.7 ms' }, { text: 'Uneven by 3.1 ms, spikes 7' }, { text: 'Work 8.4 ms, processor 2.1 ms, chip 6.9 ms' }, { text: 'Memory 812 MB, most 990 MB' },
    ...['Drawn 1440 × 900, screen 60 a second', 'At 0.3100, -0.2200, 0.0100 kpc', 'Frame galaxy', 'Seed 4417, clock 0 s', 'Loading nothing', 'Build 1e3ad2d', 'Card lost 1, made again 0'].map(text => ({ text, tone: 'quiet' as const })), { text: 'The dust march was refused by the device', tone: 'bad' }] };
  for (const [name, W, H] of [['wide', 720, 450], ['low', 378, 236], ['phone', 195, 422], ['tiny', 150, 120]] as const) {
    const [w, h] = roomFor(W, H), d = new Dots(w, h), f = frameOf(W, H); paintNumbers(d, numbers);
    // Smaller than the wheel itself: it only has to draw.
    if (name === 'tiny') continue;
    if (W > 330) expect(w).toBeLessThan(f.cx - 100); else expect(h).toBeLessThan(f.cy - 74);
    const amber = d.data.filter(c => (c & 0xffffff) === 0x4ac9ff).length; expect(amber).toBeGreaterThan(20);
    if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/numbers-${name}.png`, png(d)); }
  }
  if (process.env.SHEETS) { const { m, dots, draw } = machine(); m.tools.on = true; m.act('engine'); m.told = null; draw(); writeFileSync(`${process.env.SHEETS}/engine-menu.png`, png(dots)); m.act('bench'); m.press('set'); m.told = null; draw(); writeFileSync(`${process.env.SHEETS}/engine-ask.png`, png(dots)); }
});
