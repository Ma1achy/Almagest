import { describe, expect, it } from 'vitest';
import { level, soundSettings, SILENT } from '../../../src/ui/sounds';
import { rig } from './rig';

type Rig = ReturnType<typeof rig>;
const pages: [string, (g: Rig) => void][] = [
  ['settings', g => g.m.open('settings')], ['camera', g => g.m.open('gear')], ['edit', g => g.m.open('edit')], ['places', g => g.m.open('places')],
  // The cameras are no row of tabs any more: one sheet of pictures, narrowed by words (camera-list.test.ts).
];
/** The same four ways by each hand. */
const hands: Record<string, Record<'left' | 'right' | 'up' | 'down' | 'in', (g: Rig) => void>> = {
  keys: { left: g => g.hold('ArrowLeft'), right: g => g.hold('ArrowRight'), up: g => g.hold('ArrowUp'), down: g => g.hold('ArrowDown'), in: g => g.hold('Enter') },
  pad: { left: g => g.hold('pad:14'), right: g => g.hold('pad:15'), up: g => g.hold('pad:12'), down: g => g.hold('pad:13'), in: g => g.hold('pad:0') },
  wheel: { left: g => g.press('pad-left'), right: g => g.press('pad-right'), up: g => g.press('pad-up'), down: g => g.press('pad-down'), in: g => g.press('pad-set') },
};
const top = (g: Rig) => -(g.m.subs().length ? 2 : 1);

describe('a row of tabs', () => {
  for (const [page, open] of pages) for (const [name, h] of Object.entries(hands)) it(`${page}, by ${name}: left and right walk it, down goes in, up comes back`, () => {
    const g = rig(), { m } = g; m.attach(g.engine); m.wake(); open(g);
    m.tab(0, 0); expect(m.page!.row).toBe(top(g));
    const n = m.tabs().length;
    for (let i = 1; i < n; i++) { h.right(g); expect([m.page!.tab, m.page!.row]).toEqual([i, top(g)]); }
    h.right(g); expect([m.page!.tab, m.page!.row]).toEqual([n - 1, top(g)]);
    for (let i = n - 2; i >= 0; i--) { h.left(g); expect([m.page!.tab, m.page!.row]).toEqual([i, top(g)]); }
    h.left(g); expect(m.page!.tab).toBe(0);
    for (let i = 0; i < n; i++) {
      for (const go of [h.down, h.in]) {
        m.tab(0, i); const rows = m.rows(), first = rows.findIndex(r => !r.head);
        // New seeds has a strip of pictures to go into, not lines.
        if (m.changes!.strip) { go(g); expect(m.page!.row).toBe(0); h.up(g); expect([m.page!.tab, m.page!.row]).toEqual([i, -1]); continue; }
        if (first < 0) { go(g); expect(m.page!.row).toBe(-1); continue; }
        for (let k = top(g); k < 0; k++) go(g);
        expect([m.page!.tab, m.page!.row]).toEqual([i, first]);
        for (let k = top(g); k < 0; k++) h.up(g);
        expect([m.page!.tab, m.page!.row]).toEqual([i, top(g)]);
      }
    }
  });
  it('goes on walking while the key is held', () => {
    const { m, engine } = rig(); m.attach(engine); m.open('gear'); m.tab(0, 0);
    m.act('right'); for (let i = 0; i < 20; i++) m.act('right', true);
    expect([m.page!.tab, m.page!.row]).toEqual([m.tabs().length - 1, -1]);
  });
  it('has a second one in Controls, with the same law, and shoulder buttons and brackets change the first from anywhere', () => {
    const g = rig(), { m, hold } = g; m.attach(g.engine); m.open('settings'); m.tab(0, 0); expect(m.subs()).toEqual(['Keyboard', 'Gamepad', 'Touch']);
    hold('ArrowDown'); expect(m.page!.row).toBe(-1); hold('ArrowRight'); hold('ArrowRight'); expect([m.page!.tab, m.page!.sub, m.page!.row]).toEqual([0, 2, -1]);
    hold('ArrowRight'); expect(m.page!.sub).toBe(2); hold('ArrowUp'); expect(m.page!.row).toBe(-2); hold('ArrowRight'); expect([m.page!.tab, m.page!.row]).toEqual([1, -1]);
    hold('ArrowDown'); hold('ArrowDown'); expect(m.page!.row).toBeGreaterThan(0); hold('BracketRight'); expect(m.page!.tab).toBe(2); expect(m.page!.row).toBeGreaterThanOrEqual(0); hold('pad:6'); hold('pad:6'); expect([m.page!.tab, m.page!.sub]).toEqual([0, 0]);
  });
  it('is walked by a wheel over it', () => {
    const { m, engine, draw } = rig(); m.attach(engine); m.open('settings'); m.tab(0, 0);
    draw().bars![0]!.walk(1); expect(m.page!.tab).toBe(1); draw().bars![0]!.walk(-1); draw().bars![0]!.walk(-1); expect(m.page!.tab).toBe(0); draw().bars![1]!.walk(1); expect([m.page!.sub, m.page!.row]).toEqual([1, -1]);
  });
});

describe('settings', () => {
  it('are Controls, Video, Audio and About, and nothing that was there is gone', () => {
    const { m, engine } = rig(); m.attach(engine); m.out.benchmark = { suites: [['quick', 'Quick']], run() {} }; m.open('settings');
    const ids = (tab: string, sub = 0) => m.rows({ id: 'settings', tab: m.tabs().indexOf(tab), sub, row: 0, top: 0 }).map(r => r.id);
    expect(m.tabs()).toEqual(['Controls', 'Video', 'Audio', 'About']);
    expect(ids('Controls')).toEqual(expect.arrayContaining(['stay-fast', 'mouseTurn', 'mouseInvertY', 'bind-map', 'reset'])); expect(ids('Controls', 1)).toEqual(expect.arrayContaining(['padTurn', 'dead', 'curve', 'padInvertY', 'bind-map', 'reset'])); expect(ids('Controls', 2)).toContain('touchTurn');
    for (const sub of [0, 1, 2]) expect(ids('Controls', sub).slice(0, 4)).toEqual(ids('Controls').slice(0, 4));
    expect(ids('Video')).toEqual(expect.arrayContaining(['resolution', 'frames', 'qualityTier', 'displayGamut', 'size', 'effect', 'hiding-0', 'hiding-1', 'hiding-2', 'hiding-3', 'hide', 'marks', 'hiding-4'])); expect(ids('Audio')).toEqual(expect.arrayContaining(['sound', 'volume', 'output', 'volume-interface', 'beeps']));
    expect(m.rows({ id: 'places', tab: 2, row: 0, top: 0 }).map(r => r.id)).toEqual(expect.arrayContaining(['link', 'file']));
    for (const t of m.tabs()) for (const s of [0, 1, 2]) for (const r of m.rows({ id: 'settings', tab: m.tabs().indexOf(t), sub: s, row: 0, top: 0 })) expect(r.name + (r.text ?? '')).not.toMatch(/splat|32k|undefined/i);
  });
  it('give each kind of sound its own volume and take any kept nonsense as the usual', () => {
    const on = soundSettings({ on: true, volume: .5, output: 2, kinds: { interface: [true, .5], animals: [false, 1], nobody: [true, 1] } });
    expect(level(on, 'interface')).toBeCloseTo(.0625); expect(level(on, 'animals')).toBe(0); expect(on.output).toBe(2); expect(Object.keys(on.kinds)).toEqual(['interface', 'animals']);
    for (const x of [null, 3, 'x', { volume: 9, output: 7, kinds: 4 }, { kinds: { interface: 'x' } }]) expect(soundSettings(x)).toEqual(SILENT);
  });
});
