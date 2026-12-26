import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Instruments } from '../../../src/app/instruments';
import { Console } from '../../../src/ui/console';
import { historyText } from '../../../src/ui/console-history';
import { cameraEye } from '../../../src/core/camera';
import { galaxyScale } from '../../../src/makers/galaxy/scene/units';
import { rig } from './rig';

const tools = { cameraEye, galaxyScale };

let win: EventTarget, frames: ((t: number) => void)[] = [];
beforeEach(() => { win = new EventTarget(); frames = []; for (const [k, v] of Object.entries({ addEventListener: win.addEventListener.bind(win), requestAnimationFrame: (f: (t: number) => void) => frames.push(f), cancelAnimationFrame: () => { frames = []; }, document: { hidden: false }, navigator: { userAgent: 'Test 1.0' }, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2 })) vi.stubGlobal(k, v); });
afterEach(() => vi.unstubAllGlobals());
function made() {
  const { session, engine } = rig(), profiling: [string, boolean][] = [];
  Object.assign(session.renderer, { setProfiling: (why: string, on: boolean) => profiling.push([why, on]), device: { features: new Set(), queue: { onSubmittedWorkDone: async () => {} } } });
  Object.assign(session.renderer.gpu, { devices: 3, rebuilds: 1, safeArea: null, lastLoss: 'gone at https://x.y/secret', lease: { tier: 1 }, adapter: { info: { vendor: 'maker', architecture: 'a1' } }, memory: { snapshot: () => ({ liveBytes: 500 * 1048576, peakBytes: 600 * 1048576 }) }, faults: { refused: 2, dropped: 1, passesOut: ['film'], log: ['said once'] },
    leftOut: { parts: ['film'] }, losses: { all: () => [{ at: 0, reason: 'unknown', message: 'at https://x.y/secret', build: 'old1', scene: 'star system', width: 1920, height: 1080, parts: ['living planet'], tier: 0, liveBytes: 2e9, sent: { kind: 'frame', passes: ['body-trace'], joined: true } }] } });
  session.wantsFrame = () => true;
  return { t: new Instruments(session, engine, 'abc1234'), session, engine, profiling };
}
const say = (x: { lines: { text: string }[] }) => x.lines.map(l => l.text).join('\n');

it('counts and times nothing until it is shown, and dashes stand where nothing is known', () => {
  const { t, profiling } = made();
  expect(frames).toHaveLength(0); expect(profiling).toEqual([]); expect(say(t.read(false, true))).toContain('- pictures a second, -');
  t.numbers.open(); expect(frames).toHaveLength(1); expect(profiling).toEqual([['numbers', true]]);
  t.numbers.close(); expect(frames).toHaveLength(0); expect(profiling.at(-1)).toEqual(['numbers', false]);
});
it('puts rate, place, seed, build and losses into words', () => {
  const { t, session } = made(); t.numbers.open();
  for (let i = 0; i < 30; i++) { session.lastTelemetry = { cpuMs: 2 } as never; const f = frames; frames = []; for (const g of f) g(1000 + i * 20); }
  const text = say(t.read(true, false));
  expect(text).toContain('50 pictures a second, 20.0 ms'); expect(text).toContain('processor 2.0 ms, chip -'); expect(text).toContain('Memory 500 MB, most 600 MB'); expect(text).toMatch(/At -?[\d.]+, -?[\d.]+, -?[\d.]+ kpc/);
  expect(text).toContain(`Seed ${session.params.seed}`); expect(text).toContain('Build abc1234'); expect(text).toContain('Card lost 2, made again 1'); expect(text).toContain('no clock in this browser');
});
it('gives the place in units that agree in every frame', () => {
  const { t, session, engine } = made(), { cameraEye, galaxyScale } = tools, read = () => /At (\S+), (\S+), (\S+) kpc\nFrame (\S+)/.exec(say(t.read(false, false)))!;
  engine.setMode('fly'); session.camera.flyPos = [.4, -.3, .02]; const k = galaxyScale(session.params), near = read();
  expect(near.slice(1, 4).map(Number)).toEqual(cameraEye(session.camera).map(x => Number((x * k).toFixed(4))));
  // Far outside another frame takes over; the distance from the middle is the same length.
  session.camera.flyPos = [900, 0, 0]; const far = read(); expect(Math.hypot(...far.slice(1, 4).map(Number)) / (900 * k)).toBeCloseTo(1, 3);
});
it('tells where one stands in a star system, in its frame', () => { const { t, engine } = made(); engine.loadScene('two-suns'); expect(say(t.read(false, false))).toMatch(/km\nFrame two-suns/); });
it('writes the console out without addresses and paths', () => {
  const c = new Console(() => 0, () => 0); c.error('Broken in /Users/someone/thing.js'); c.error('Refused by https://a.b/c?d');
  const text = historyText(c); expect(text).toContain('Broken in <path>'); expect(text).toContain('Refused by <address>'); expect(text).not.toMatch(/someone|https?:/);
});
it('keeps what went wrong for the report, without addresses and paths', () => {
  const { t } = made();
  win.dispatchEvent(Object.assign(new Event('error'), { message: 'Broken in /Users/someone/thing.js' })); win.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('Refused by https://a.b/c?d') }));
  const r = t.report(); expect(r).toContain('Test 1.0'); expect(r).toContain('maker, a1'); expect(r).toContain('passes left out: film'); expect(r).toContain('said once'); expect(r).toContain('Last loss: gone at <address>'); expect(r).toContain('Left out after losses: film');
  expect(r).toContain('1970-01-01 00:00:00 UTC; unknown: at <address>; build old1; 1920 × 1080, tier 0, 2000 MB; star system with living planet; last sent: frame (body-trace), passes joined'); expect(r).not.toMatch(/someone|https?:|secret/);
});
