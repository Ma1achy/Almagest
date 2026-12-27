/**
 * Unit tests for the unified Minecraft-style console and its command table:
 * 1. The command table (all 14 commands, record shape, engine integration, window.almagest.run)
 * 2. Message deduplication / counting, fading, and errors never vanishing unseen
 * 3. Copy and export text format (timestamp, kind, build version, graphics name, count, sanitised)
 * 4. Nothing writes a message past the console (old places removed, global/GPU/worker paths route to console)
 */
import { plugs } from '../../../src/session/plug/for-tools.mjs';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startInterface } from '../../../src/app/interface';
import { COMMANDS, environmentOf, runCommand } from '../../../src/ui/commands';
import { Console, entryText, paintConsole } from '../../../src/ui/console';
import { historyFile, historyText, paintHistory } from '../../../src/ui/console-history';
import { connectConsole, logMessage } from '../../../src/core/messages';
import { Dots } from '../../../src/ui/screen';
import { frameOf, type Laid } from '../../../src/ui/paint';
import { Faults } from '../../../src/engine/gpu/faults';
import { noteFault } from '../../../src/core/spawn';
import { offerFile } from '../../../src/app/record';
import { rig } from './rig';

afterEach(() => {
  connectConsole(null);
  vi.restoreAllMocks();
});

describe('console counting, fading, and error permanence', () => {
  it('collapses repeated identical messages into one line with a count', () => {
    let t = 1000, wall = Date.UTC(2026, 11, 25, 12, 0, 0);
    const c = new Console(() => t, () => wall);
    c.info('Dust settled');
    t += 500; wall += 500;
    c.info('Dust settled');
    t += 500; wall += 500;
    c.info('Dust settled');
    expect(c.entries).toHaveLength(1);
    expect(c.entries[0]!.count).toBe(3);
    expect(entryText(c.entries[0]!)).toBe('Dust settled (×3)');

    // Interleaved repetition still collapses into one line moved to the newest slot.
    c.warn('Low memory');
    c.info('Dust settled');
    expect(c.entries).toHaveLength(2);
    expect(c.entries[1]!.text).toBe('Dust settled');
    expect(c.entries[1]!.count).toBe(4);

    // Same text with a different kind stays separate.
    c.error('Dust settled');
    expect(c.entries).toHaveLength(3);
    expect(c.entries[2]!.kind).toBe('error');
    expect(c.entries[2]!.count).toBe(1);
  });

  it('fades info and warning lines after some seconds, while errors never vanish unseen', () => {
    let t = 0;
    const c = new Console(() => t);
    c.info('Hello', { ms: 2000 });
    c.warn('Careful', { ms: 3000 });
    c.error('Graphics fault');

    expect(c.visible(0).map(e => e.text)).toEqual(['Hello', 'Careful', 'Graphics fault']);
    expect(c.opacity(c.entries[0]!, 1999)).toBe(1);
    expect(c.opacity(c.entries[0]!, 2750)).toBeCloseTo(0.5, 2);
    expect(c.opacity(c.entries[0]!, 3600)).toBe(0);

    // Long after normal messages fade, unseen errors stay at full opacity.
    t = 1_000_000;
    expect(c.visible(t).map(e => e.text)).toEqual(['Graphics fault']);
    expect(c.opacity(c.entries[2]!, t)).toBe(1);
    expect(c.unseenErrors()).toHaveLength(1);

    // Even if flooded with 20 info lines, unseen errors are never pushed off-screen.
    for (let i = 0; i < 20; i++) c.info(`Line ${i}`, { ms: 5000 });
    expect(c.visible(t).some(e => e.text === 'Graphics fault')).toBe(true);

    // Opening the console marks errors seen; after closing, they fade normally.
    c.openWith('');
    expect(c.unseenErrors()).toHaveLength(0);
    c.close();
    expect(c.opacity(c.entries.find(e => e.text === 'Graphics fault')!, t + 20_000)).toBe(0);
  });

  it('draws at bottom left in dot letters with no dark panel, pushes older lines up, and scrolls when open', () => {
    const t = 1000;
    const c = new Console(() => t);
    const d = new Dots(400, 240);
    const f = frameOf(d.w, d.h);
    const noop = { copy() {}, exportLog() {}, clear() {}, close() {} };

    // Closed and empty draws zero pixels (no dark panel).
    const emptyLaid: Laid = { zones: [], areas: [], list: null, said: '' };
    paintConsole(d, c, f, emptyLaid, noop, { now: t });
    expect(d.data.some(Boolean)).toBe(false);

    // Closed with lines draws at bottom-left, no solid dark rectangle filling the area.
    c.info('Older message');
    c.info('Newer message');
    const closedLaid: Laid = { zones: [], areas: [], list: null, said: '' };
    paintConsole(d, c, f, closedLaid, noop, { now: t });
    // Pixels exist in the bottom-left quadrant, none in the top half or far right.
    let bottomLeft = 0, topHalf = 0;
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
      if (!d.data[y * d.w + x]) continue;
      if (y < d.h / 2) topHalf++;
      else if (x < d.w / 2) bottomLeft++;
    }
    expect(bottomLeft).toBeGreaterThan(50);
    expect(topHalf).toBe(0);
    // No dark panel: most pixels in the text bounding box stay transparent (0).
    let filled = 0, total = 0;
    for (let y = d.h - 45; y < d.h - 10; y++) for (let x = 10; x < 120; x++) { total++; if (d.data[y * d.w + x]) filled++; }
    expect(filled / total).toBeLessThan(0.35);

    // Opened with many lines exposes scrolling, Copy/Export/Clear/Close buttons, and input field.
    for (let i = 0; i < 40; i++) c.info(`History entry ${i}`);
    c.history = paintHistory; c.openWith('/');
    d.clear();
    const openLaid: Laid = { zones: [], areas: [], list: null, said: '' };
    paintConsole(d, c, f, openLaid, noop, { now: t });
    expect(openLaid.zones.map(z => z.id)).toEqual(expect.arrayContaining(['console-input', 'console-copy', 'console-export', 'console-clear', 'console-close']));
    expect(c.maxScroll).toBeGreaterThan(0);
    c.scrollBy(5);
    expect(c.scroll).toBe(5);
    c.scrollBy(-99);
    expect(c.scroll).toBe(0);
  });
});

describe('copy and export text format', () => {
  it('includes build version, graphics name, timestamps, all four kinds, counts, and strips local paths', () => {
    let wall = Date.UTC(2026, 11, 25, 23, 48, 41, 123);
    const c = new Console(() => 0, () => wall);
    c.meta = { version: () => '0.1.0 (abc1234)', graphics: () => 'Apple, apple-m3, Apple M3 Pro' };

    c.error('Shader failed at /Users/alice/dev/shader.wgsl');
    c.error('Shader failed at /Users/alice/dev/shader.wgsl');
    wall += 1000;
    c.warn('Reduced resolution');
    wall += 1000;
    c.info('At Spiral');
    wall += 1000;
    c.debug('Lifted coordinate from https://example.test/secret');

    const text = historyText(c);
    expect(text).toContain('Almagest 0.1.0 (abc1234)');
    expect(text).toContain('Graphics: Apple, apple-m3, Apple M3 Pro');
    expect(text).toContain('[2026-12-25 23:48:41.123 UTC] [ERROR] Shader failed at <path> (×2)');
    expect(text).toContain('[2026-12-25 23:48:42.123 UTC] [WARNING] Reduced resolution');
    expect(text).toContain('[2026-12-25 23:48:43.123 UTC] [INFO] At Spiral');
    expect(text).toContain('[2026-12-25 23:48:44.123 UTC] [DEBUG] Lifted coordinate from <address>');
    expect(text).not.toContain('/Users/alice');
    expect(text).not.toContain('example.test');
    expect(historyFile(c.wall())).toBe('almagest-log-2026-12-25-234844.txt');
  });
});

describe('command table and external runner', () => {
  // A system's own verbs come by its plug.
  const EXPECTED = [
    'help', 'goto', 'tp', 'time', 'speed', 'seed', 'view', 'debug', 'fps', 'stats', 'copy', 'export', 'clear', 'bench', 'open',
    'close', 'state', 'where', 'go', 'turn', 'lens', 'orbit', 'walk', 'set', 'read', 'frame', 'lod', 'views', 'check', 'look',
    'film', 'compare', 'buffer', 'texture', 'shader', 'pixel', 'profile', 'gen', 'happenings', 'sound', 'way', 'physics',
    'particles', 'page', 'proof', 'see', 'hand', 'faults', 'dump', 'watch', 'record', 'diff', 'survey', 'sheet', 'doctor', 'mcp',
    'stop', 'step', 'run', 'stamp', 'passes', 'records', 'hunt', 'plugs',
    ...plugs.flatMap(plug => plug.verbs ?? []).map(verb => verb.name),];

  it('defines every required command in one table with (name, words, help, run)', () => {
    expect(COMMANDS.map(c => c.name)).toEqual(EXPECTED);
    for (const cmd of COMMANDS) {
      expect(typeof cmd.name).toBe('string');
      expect(typeof cmd.words).toBe('string');
      expect(typeof cmd.help).toBe('string');
      expect(cmd.help.length).toBeGreaterThan(3);
      expect(typeof cmd.run).toBe('function');
    }
  });

  it('lists diagnostic scales and refuses incomplete pixel coordinates', async () => {
    const r = rig();
    r.m.attach(r.engine);
    const env = environmentOf(r.m);
    const list = JSON.parse(await runCommand('/view list json', env));
    expect(list).toContainEqual(expect.objectContaining({ id: 'steps', scale: expect.stringContaining('0') }));
    expect(await runCommand('pixel 23', env)).toContain('Try pixel');
  });

  it('runs every command through engine functions and returns text answers', () => {
    const r = rig();
    r.m.attach(r.engine);
    let copied = '', downloaded = { text: '', name: '' }, benched = '', numbersOn = false;
    r.m.out.copyText = async text => { copied = text; return true; };
    r.m.out.download = (_blob, name) => { downloaded.name = name; };
    r.m.out.numbers = t => { numbersOn = t.on; };
    r.m.out.benchmark = { suites: [['short', 'Short'], ['full', 'Full']], run: id => { benched = id; } };
    r.m.console.meta = { version: () => '0.1.0 (test)', graphics: () => 'Test GPU' };
    const env = { ...environmentOf(r.m), downloadText: (text: string, name: string) => { downloaded = { text, name }; } };
    const run = (line: string) => runCommand(line, env);

    // help (all & single command)
    const allHelp = run('/help');
    for (const name of EXPECTED) expect(allHelp).toContain('/' + name);
    expect(run('help goto')).toContain('/goto NAME or ADDRESS');

    // goto (scene, body, system)
    expect(run('/goto barred')).toContain('Barred');
    expect(r.session.activeScenario.id).toBe('barred');
    expect(run('/goto two-suns')).toMatch(/Two suns|World/);
    expect(r.engine.system).not.toBeNull();
    expect(run('/goto moon')).toContain('Moon');
    expect(run('/goto nonexistent-place-xyz')).toContain('Not found');

    // tp
    r.engine.loadScene('spiral');
    const tpAns = run('/tp 1.5 -2.25 0.5');
    expect(tpAns).toContain('1.5, -2.25, 0.5');
    expect(r.session.camera.mode).toBe('fly');
    expect(r.session.camera.flyPos).toEqual([1.5, -2.25, 0.5]);
    expect(run('/tp nope')).toContain('Usage');

    // time
    r.engine.loadScene('two-suns');
    expect(run('/time 2030-06-01')).toContain('2030');
    expect(run('/time play')).toContain('running');
    expect(r.engine.playing).toBe(true);
    expect(run('/time pause')).toContain('paused');
    expect(r.engine.playing).toBe(false);
    expect(run('/time 3600')).toContain('2026');

    // speed
    expect(run('/speed 12.5')).toBe('Speed 12.5');
    expect(r.session.camera.flySpeed).toBe(12.5);
    expect(run('/speed')).toBe('Speed 12.5');

    // seed
    r.engine.loadScene('spiral');
    expect(run('/seed 12345')).toBe('Seed 12345');
    expect(r.session.params.seed).toBe(12345);
    expect(run('/seed')).toContain('12345');

    // view
    expect(run('/view dust')).toContain('Dust depth');
    expect(r.session.obs.shaderDebugMode).toBe(1);
    expect(run('/view photometric')).toContain('Photometric');
    expect(r.session.obs.shaderDebugMode).toBe(0);
    expect(run('/view fly')).toContain('fly');
    expect(r.engine.mode).toBe('fly');
    expect(run('/view octree')).toContain('Octree on');
    expect(r.session.debug.showOctree).toBe(true);

    // debug
    expect(run('/debug on')).toBe('Debug on');
    expect(r.m.console.debugOn).toBe(true);
    expect(numbersOn).toBe(true);
    expect(run('/debug off')).toBe('Debug off');
    expect(r.m.console.debugOn).toBe(false);
    expect(numbersOn).toBe(false);
    expect(r.session.debug.showOctree).toBe(false);

    // fps & stats
    expect(run('/fps')).toMatch(/fps|No frames/);
    const hier = { activeL0: 1, activeL1: 0, activeL2: 0, activeL3Plus: 0, totalBlocks: 1, spawnsThisFrame: 0, evictionsThisFrame: 0, totalSplatsInCache: 0 };
    const sf = { baseStarCount: 0, octreeDynamicCount: 0, totalActive: 0, activeCells: 0, splitEvents: 0, mergeEvents: 0 };
    r.session.perfMonitor.recordRenderedRafFrame(100, false, undefined, null, hier as never, sf as never, 0);
    r.session.perfMonitor.recordRenderedRafFrame(116.7, false, undefined, null, hier as never, sf as never, 0);
    expect(run('/fps')).toContain('60 fps');
    expect(run('/stats')).toContain('Seed 12345');

    // copy & export
    expect(run('/copy')).toMatch(/^Copied \d+/);
    expect(copied).toContain('Almagest 0.1.0 (test)');
    expect(copied).toContain('Graphics: Test GPU');
    expect(run('/export')).toMatch(/^Exported almagest-log-.*\.txt$/);
    expect(downloaded.text).toContain('Almagest 0.1.0 (test)');
    expect(downloaded.name).toMatch(/^almagest-log-.*\.txt$/);

    // bench
    expect(run('/bench list')).toContain('short');
    expect(run('/bench full')).toContain('Full');
    expect(benched).toBe('full');

    // clear
    expect(r.m.console.entries.length).toBeGreaterThan(0);
    expect(run('/clear')).toBe('Cleared');
    expect(r.m.console.entries).toHaveLength(0);

    // unknown command
    expect(run('/doesnotexist')).toContain('Unknown command');
  });

  it('opens with T and /, runs commands on Enter, recalls history, and closes on Esc', async () => {
    const r = rig();
    r.m.attach(r.engine);
    r.hold('KeyT');
    expect(r.m.console.open).toBe(true);
    expect(r.m.console.input).toBe('');
    r.m.esc();
    expect(r.m.console.open).toBe(false);

    r.hold('Slash');
    expect(r.m.console.open).toBe(true);
    expect(r.m.console.input).toBe('/');
    r.m.typed('/speed 5');
    r.m.enter();
    await vi.waitFor(() => { expect(r.session.camera.flySpeed).toBe(5); });
    expect(r.m.console.entries.some(e => e.text === 'Speed 5')).toBe(true);

    // Up recalls previous command
    r.m.act('up');
    expect(r.m.console.input).toBe('/speed 5');
    r.m.esc();
    expect(r.m.console.open).toBe(false);
  });

  it('exposes window.almagest.run("...") to drive the same command table from outside', async () => {
    class El extends EventTarget {
      classList = { toggle() {} }; style: Record<string, string> = {}; dataset: Record<string, string> = {}; children: El[] = []; parent?: El; id = ''; className = ''; textContent = ''; hidden = false; ariaLabel: string | null = null; ariaPressed: string | null = null; tabIndex = 0; width = 0; height = 0; value = ''; type = ''; [k: string]: unknown;
      setAttribute(k: string, v: string) { this[k] = v; }
      append(...l: El[]) { for (const e of l) this.insertBefore(e, null); }
      insertBefore(e: El, at: El | null) { e.remove(); const i = at ? this.children.indexOf(at) : this.children.length; this.children.splice(i, 0, e); e.parent = this; }
      remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = undefined; }
      get firstElementChild(): El | null { return this.children[0] ?? null; }
      get nextElementSibling(): El | null { return this.parent?.children[this.parent.children.indexOf(this) + 1] ?? null; }
      get clientWidth() { return 1440; } get clientHeight() { return 900; }
      getBoundingClientRect() { return { left: 0, top: 0, width: 1440, height: 900 }; }
      getContext() { return { putImageData() {}, drawImage() {} }; }
      focus() {} blur() {} select() {} click() {} setPointerCapture() {}
    }
    const ids: Record<string, El> = {}, win = Object.assign(new EventTarget(), { setTimeout: () => 0 });
    const doc = Object.assign(new El(), { hidden: false, activeElement: null, pointerLockElement: null, documentElement: new El(), body: new El(), createElement: () => new El(), getElementById: (id: string) => ids[id] ??= new El() });
    const page: Record<string, unknown> = { document: doc, window: win, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2, matchMedia: () => ({ matches: false, addEventListener() {} }), visualViewport: null, HTMLElement: El, HTMLInputElement: El, HTMLButtonElement: El, HTMLTextAreaElement: class {}, HTMLSelectElement: class {}, ImageData: class { constructor(readonly data: unknown, readonly width: number, readonly height: number) {} }, requestAnimationFrame: () => 0, getComputedStyle: () => ({ fontSize: '16px' }), addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), dispatchEvent: win.dispatchEvent.bind(win), navigator: { platform: 'MacIntel', getGamepads: () => [] }, localStorage: { getItem: () => null, setItem() {} }, location: { href: 'http://localhost/', search: '', reload() {} } };
    for (const [k, v] of Object.entries(page)) vi.stubGlobal(k, v);
    try {
      const ui = startInterface();
      const { engine } = rig();
      ui.digicam.attach(engine);
      expect(typeof window.almagest?.run).toBe('function');
      expect(await window.almagest!.run('/help seed')).toContain('/seed');
      expect(await window.almagest!.run('/seed 777')).toBe('Seed 777');
      expect(engine.session.params.seed).toBe(777);
      expect(await window.almagest!.run('speed 9')).toBe('Speed 9');
      expect(engine.session.camera.flySpeed).toBe(9);
      await expect(window.almagest!.run('/copy')).rejects.toThrow('engine verb');
      expect(window.almagest!.console).not.toHaveProperty('sent');
      expect(await window.almagest!.ask(['read','camera.flySpeed'])).toMatchObject({value:9});
      expect(await window.almagest!.run('/clear')).toBe('Cleared');
      expect(window.almagest!.console.entries).toHaveLength(0);
    } finally {
      await new Promise(r => setTimeout(r, 20));
      vi.unstubAllGlobals();
    }
  });
});

describe('nothing writes a message past the console', () => {
  const srcRoot = resolve(__dirname, '../../../src');

  it('removes status-banner.ts and all old screen-message renderers', () => {
    expect(existsSync(join(srcRoot, 'status-banner.ts'))).toBe(false);

    const paintSrc = readFileSync(join(srcRoot, 'ui/paint.ts'), 'utf8');
    expect(paintSrc).not.toContain('function missed(');
    // The keys for newcomers are no message: they stay.
    expect(paintSrc).toContain('firstKeys(');
    expect(paintSrc).not.toContain('m.told');
    expect(paintSrc).not.toContain('m.starting');
    expect(paintSrc).not.toContain('Picture missing');

    const menuSrc = readFileSync(join(srcRoot, 'ui/menu-page.ts'), 'utf8');
    expect(menuSrc).not.toContain('m.told');
    expect(menuSrc).not.toContain('warns()');

    const overSrc = readFileSync(join(srcRoot, 'ui/over.ts'), 'utf8');
    expect(overSrc).toContain('function firstKeys(');

    const recordSrc = readFileSync(join(srcRoot, 'app/record.ts'), 'utf8');
    expect(recordSrc).not.toContain("createElement('div')");

    const liveSrc = readFileSync(join(srcRoot, 'app/measure/live.ts'), 'utf8');
    expect(liveSrc).not.toContain("createElement('div')");
    expect(liveSrc).not.toContain('measure-live');

    const overlaySrc = readFileSync(join(srcRoot, 'ui/overlay.ts'), 'utf8');
    expect(overlaySrc).toContain("l.tone !== 'bad'");
  });

  it('has zero references to showStatus or floating DOM message banners across src/ui, src, src/app', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return walk(full);
      return full.endsWith('.ts') ? [full] : [];
    });
    const files = [
      ...walk(join(srcRoot, 'ui')),
      ...walk(join(srcRoot, 'engine/gpu')),
      ...walk(join(srcRoot, 'app')),
      join(srcRoot, 'main.ts'),
    ];
    for (const f of files) {
      const text = readFileSync(f, 'utf8'), rel = relative(srcRoot, f);
      expect(text, rel).not.toMatch(/\bshowStatus\b|\bonNote\b|status-banner/);
      // Only allowed div creation in UI/app/gpu are invisible glass layers, veil, and last-picture cover.
      if (!/^(ui\/glass\.ts|app\/interface\.ts|engine\/gpu\/last-picture\.ts)$/.test(rel)) {
        expect(text, rel).not.toContain("createElement('div')");
      }
    }
  });

  it('routes global logMessage, GPU Faults, worker faults, and record offerFile into the one console', () => {
    const c = new Console(() => 1000);
    // Early messages before connectConsole are buffered and flushed in.
    logMessage('Early boot note', 'info');
    connectConsole(c);
    expect(c.entries.map(e => [e.kind, e.text])).toEqual([['info', 'Early boot note']]);

    // GPU Faults default logger reaches the console as an error.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const faults = new Faults();
    faults.say('Pass refused by device');
    expect(c.entries.some(e => e.kind === 'error' && e.text === 'Pass refused by device')).toBe(true);

    // Worker faults reach the console as an error via logMessage.
    noteFault('Worker test failed');
    expect(c.entries.some(e => e.kind === 'error' && e.text === 'Worker test failed')).toBe(true);

    // Recording finish notification reaches the console with a Save action instead of a DOM div.
    offerFile('{}', 'rec.json');
    const rec = c.entries.find(e => e.actionId === 'save-recording');
    expect(rec).toBeDefined();
    expect(rec!.label).toBe('Save');

    // Paint never draws m.told in the bottom line beside the wheel; only the bottom-left console draws it.
    const r = rig(720, 450);
    r.m.attach(r.engine);
    r.m.tell('Only in console');
    r.draw();
    let bottomRightText = 0;
    for (let y = 400; y < 440; y++) for (let x = 450; x < 640; x++) if (r.dots.data[y * 720 + x]) bottomRightText++;
    expect(bottomRightText).toBe(0);
  });
});
