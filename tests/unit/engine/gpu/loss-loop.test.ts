// A machine whose graphics process dies whenever the whole scene is drawn, in a browser that counts the deaths as Chromium does.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ENGINE_EVENT, GpuContext, MemoryPressure, type EngineNews } from '../../../../src/engine/gpu/context';
import { LeftOut, Losses, lossLines, type Loss, type Part } from '../../../../src/engine/gpu/losses';
import { SUBMIT_BUDGET_MS, carefulSubmits } from '../../../../src/engine/gpu/memory/submit-budget';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36', SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const BLOCK_MS = 120_000;

/** `dies(n)`: frames the n-th device lives. Two deaths in two minutes and the browser gives nothing until they are two minutes old. */
function browser(agent: string, dies: (n: number) => number, blocks = true) {
  const deaths: number[] = [], asked: number[] = [], news: EngineNews[] = [], reload = vi.fn((byHand?: boolean) => !!byHand);
  let made = 0, lose: ((message: string) => void) | null = null, left = Infinity;
  const requestAdapter = async () => {
    asked.push(Date.now());
    if (blocks && deaths.filter(t => Date.now() - t < BLOCK_MS).length >= 2) return null;
    return { limits: { maxTextureDimension2D: 16384, maxBufferSize: 1 << 28, maxStorageBufferBindingSize: 1 << 27 }, features: new Set(), info: { vendor: 'maker' }, requestDevice: async () => {
      let gone!: (i: unknown) => void; const lost = new Promise(r => { gone = r; });
      left = dies(++made); lose = message => { deaths.push(Date.now()); lose = null; gone({ reason: 'unknown', message }); };
      return { lost, limits: { maxTextureDimension2D: 16384 }, addEventListener() {}, destroy() { gone({ reason: 'destroyed', message: '' }); }, pushErrorScope() {}, popErrorScope: async () => null };
    } };
  };
  vi.stubGlobal('navigator', { userAgent: agent, gpu: { requestAdapter } });
  vi.stubGlobal('CustomEvent', class { constructor(readonly type: string, readonly init: { detail: EngineNews }) {} });
  vi.stubGlobal('dispatchEvent', (e: { type: string; init: { detail: EngineNews } }) => { if (e.type === ENGINE_EVENT) news.push(e.init.detail); });
  const gpu = new GpuContext(() => {}, () => {}, () => {}, () => {}); gpu.onAdapterGone = reload; gpu.renderArea = 1920 * 1080;
  /** Draws sixteen frames a second for so long; the first four of a device have no march yet. */
  const draw = async (seconds: number) => {
    for (let i = 0; i < seconds * 16; i++) {
      if (gpu.phase === 'ready') { gpu.submitted(Promise.resolve(), true, gpu.frames >= 4); if (--left <= 0) lose?.('GPU connection lost'); }
      await vi.advanceTimersByTimeAsync(62.5);
    }
  };
  return { gpu, deaths, asked, news, reload, draw };
}
beforeEach(() => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {});
  const kept = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});
afterEach(() => { carefulSubmits(false); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('ends: a device that dies soon after its first pictures is not asked for again and again', async () => {
  const b = browser(CHROME, () => 20); await b.gpu.connect(); await b.draw(900);
  // Three deaths and Chrome turns the graphics off until it is started again; the fourth was let go of by us.
  expect(b.deaths.length).toBeLessThanOrEqual(4); expect(b.gpu.phase).toBe('failed');
  // Never asked while the browser says no, so its own refusals are never met.
  for (const [i, t] of b.deaths.entries()) if (i) expect(b.asked.filter(a => a > t && a < b.deaths[i - 1]! + BLOCK_MS), `after death ${i + 1}`).toEqual([]);
  expect(b.reload).not.toHaveBeenCalled();
});
it('ends also where the browser never says no', async () => {
  const b = browser(CHROME, () => 20, false); await b.gpu.connect(); await b.draw(900);
  expect(b.deaths.length).toBeLessThanOrEqual(4); expect(b.gpu.phase).toBe('failed');
});
it('waits three seconds after the first loss, and after the second until 125 s after the first, counting down', async () => {
  const b = browser(CHROME, n => n < 3 ? 32 : Infinity); await b.gpu.connect();
  await b.draw(3); expect(b.asked).toHaveLength(1); expect(b.deaths).toHaveLength(1);
  await b.draw(2.2); expect(b.asked).toHaveLength(2); expect(b.asked[1]! - b.deaths[0]!).toBeGreaterThanOrEqual(3000);
  await b.draw(5); expect(b.deaths).toHaveLength(2);
  const counts = b.news.filter(n => n.seconds !== undefined); expect(counts[0]!.text).toBe('The graphics card stopped twice in two minutes.');
  expect(counts[0]!.state).toBe('recovering'); expect(counts[0]!.act).toBeUndefined();
  for (const [i, n] of counts.entries()) if (i) expect(n.seconds).toBe(counts[i - 1]!.seconds! - 1);
  // Hiding the tab and coming back does not ask sooner.
  b.gpu.setPaused(true); await b.draw(5); b.gpu.setPaused(false); await b.draw(5); expect(b.asked).toHaveLength(2); expect(b.gpu.askAgain()).toBe(false);
  await b.draw(130); expect(b.asked).toHaveLength(3); expect(b.asked[2]! - b.deaths[0]!).toBeGreaterThanOrEqual(125_000); expect(b.asked[2]! - b.deaths[0]!).toBeLessThan(127_000);
  expect(b.gpu.phase).toBe('ready'); expect(b.gpu.engine.state).toBe('running'); expect(b.gpu.engine.seconds).toBeUndefined();
});
it('gives a smaller picture, one tier less and shorter submits at the first loss already', async () => {
  const b = browser(CHROME, n => n < 2 ? 32 : Infinity); await b.gpu.connect(); const usual = SUBMIT_BUDGET_MS; expect(b.gpu.telemetry.gpuTier).toBe(0);
  await b.draw(8); expect(b.gpu.phase).toBe('ready'); expect(b.gpu.telemetry.gpuTier).toBe(1); expect(b.gpu.safeArea).toBe(Math.floor(1920 * 1080 / 2.25)); expect([usual, SUBMIT_BUDGET_MS]).toEqual([120, 40]);
  // The next page has it from the start, whatever build it is.
  b.gpu.close(); const next = browser(CHROME, () => Infinity); next.gpu.buildId = 'another'; await next.gpu.connect(); expect(next.gpu.safeArea).toBe(Math.floor(1920 * 1080 / 2.25)); expect(SUBMIT_BUDGET_MS).toBe(40);
});
it('gives back one level after three good minutes, before the eyes of the visitor, and all of them in time', async () => {
  const b = browser(CHROME, n => n < 3 ? 32 : Infinity), tier = () => b.gpu.telemetry.gpuTier, full = b.gpu.renderArea = 3840 * 2160;
  await b.gpu.connect(); await b.draw(5); b.gpu.renderArea = b.gpu.safeArea!; await b.draw(135); expect(b.deaths).toHaveLength(2); expect(tier()).toBe(2); const { device } = b.gpu.lease!, { rebuilds } = b.gpu;
  await b.draw(100); expect(tier()).toBe(2); expect(SUBMIT_BUDGET_MS).toBe(40);
  await b.draw(110); expect(tier()).toBe(1); expect(b.gpu.safeArea! / (full / 2.25)).toBeCloseTo(1, 4); expect(SUBMIT_BUDGET_MS).toBe(40);
  await b.draw(190); expect(tier()).toBe(0); expect(b.gpu.safeArea).toBeNull(); expect(b.gpu.smaller).toBe(false); expect(SUBMIT_BUDGET_MS).toBe(120);
  // On the device and the resources there are: nothing is set up again.
  expect(b.gpu.lease!.device).toBe(device); expect(b.gpu.rebuilds).toBe(rebuilds); expect(b.gpu.lease!.active).toBe(true);
}, 30_000);
it('stays down for the visit when a loss follows soon after it went up, and not when it follows late', async () => {
  for (const [lives, stays] of [[400, true], [1000, false]] as const) {
    localStorage.removeItem('almagest.gpu.losses'); localStorage.removeItem('almagest.gpu.heldArea');
    const b = browser(CHROME, n => n === 1 ? 32 : n === 2 ? lives * 16 : Infinity), tier = () => b.gpu.telemetry.gpuTier; await b.gpu.connect(); await b.draw(6); expect(tier()).toBe(1);
    await b.draw(200); expect(tier()).toBe(0);
    await b.draw(lives - 180); expect(b.deaths).toHaveLength(2); expect(tier()).toBe(1);
    await b.draw(200); expect(tier(), `after ${lives} s`).toBe(stays ? 1 : 0); b.gpu.close();
  }
}, 30_000);
it('gives back what went for want of memory once half of it is free, and at once when asked', async () => {
  const b = browser(CHROME, () => Infinity); await b.gpu.connect(); await b.draw(1); b.gpu.fail(new MemoryPressure('no room')); await b.draw(5); expect(b.gpu.telemetry.gpuTier).toBe(1); expect(b.gpu.smaller).toBe(true);
  const most = b.gpu.mostBytes; b.gpu.mostBytes = -1; await b.draw(200); expect(b.gpu.telemetry.gpuTier).toBe(1);
  b.gpu.mostBytes = most; await b.draw(3); expect(b.gpu.telemetry.gpuTier).toBe(0);
  // Short again soon: it stays, until the visitor asks.
  b.gpu.fail(new MemoryPressure('no room')); await b.draw(220); expect(b.gpu.telemetry.gpuTier).toBe(1);
  b.gpu.fullAgain(); expect(b.gpu.telemetry.gpuTier).toBe(0); expect(b.gpu.smaller).toBe(false);
}, 30_000);
it('waits after the second loss for nothing but the rest of the 125 seconds', async () => {
  // 55 s apart, as on the bench: 70 s of rest, and the device is asked for at once.
  const b = browser(CHROME, n => n === 1 ? 32 : n === 2 ? 16 * 52 : Infinity); await b.gpu.connect(); await b.draw(62); expect(b.deaths).toHaveLength(2);
  const apart = (b.deaths[1]! - b.deaths[0]!) / 1000; expect(apart).toBeGreaterThan(50); await b.draw(80);
  expect(b.asked).toHaveLength(3); expect((b.asked[2]! - b.deaths[1]!) / 1000 - (125 - apart)).toBeLessThan(.2); expect(b.gpu.phase).toBe('ready');
});
it('keeps its workers after a loss, and gives them up only for want of memory', async () => {
  const b = browser(CHROME, n => n < 2 ? 32 : Infinity); await b.gpu.connect(); expect(b.gpu.short).toBe(false);
  await b.draw(8); expect(b.gpu.telemetry.gpuTier).toBe(1); expect(b.gpu.short).toBe(false);
  b.gpu.fail(new MemoryPressure('no room')); await b.draw(1); expect(b.gpu.telemetry.gpuTier).toBe(2); expect(b.gpu.short).toBe(true);
});
it('counts attempts anew only after half a minute of drawing with the march in it', async () => {
  const failures = (g: GpuContext) => (g as unknown as { failures: number }).failures;
  const b = browser(CHROME, n => n < 2 ? 32 : Infinity); await b.gpu.connect(); await b.draw(6); expect(b.gpu.phase).toBe('ready');
  await b.draw(20); expect(failures(b.gpu)).toBe(1); await b.draw(20); expect(failures(b.gpu)).toBe(0);
  localStorage.removeItem('almagest.gpu.losses');
  const c = browser(CHROME, n => n < 2 ? 32 : Infinity); await c.gpu.connect(); await c.draw(6);
  expect(c.gpu.phase).toBe('ready');
  for (let i = 0; i < 60 * 16; i++) { c.gpu.submitted(Promise.resolve(), true, false); await vi.advanceTimersByTimeAsync(62.5); }
  expect(failures(c.gpu)).toBe(1);
});
it('reloads by itself in WebKit alone, and offers it there while it waits', async () => {
  const b = browser(CHROME, () => 32); await b.gpu.connect(); await b.draw(1); vi.stubGlobal('navigator', { userAgent: CHROME, gpu: { requestAdapter: async () => null } });
  await b.draw(60); expect(b.gpu.phase).toBe('failed'); expect(b.reload).not.toHaveBeenCalled(); expect(b.gpu.engine).toMatchObject({ text: 'Graphics unavailable. No graphics adapter available', label: 'Retry' });
  const s = browser(SAFARI, () => 32); await s.gpu.connect(); await s.draw(1); vi.stubGlobal('navigator', { userAgent: SAFARI, gpu: { requestAdapter: async () => null } });
  await s.draw(10); s.gpu.engine.act?.(); expect(s.reload).toHaveBeenCalled();
});
it('keeps the last five losses with what was drawn, and nothing of the person', async () => {
  const b = browser(CHROME, () => 32); b.gpu.buildId = '1.0 abc'; await b.gpu.connect();
  b.gpu.shown = { scene: 'star system', width: 1920, height: 1080, parts: ['living planet'] }; b.gpu.sent = { kind: 'rest', passes: ['body-trace'], joined: false };
  await b.draw(3);
  const [l] = new Losses().all(); expect(l).toMatchObject({ reason: 'unknown', message: 'GPU connection lost', build: '1.0 abc', width: 1920, height: 1080, tier: 0, scene: 'star system', parts: ['living planet'], sent: { kind: 'rest', passes: ['body-trace'], joined: false } });
  expect(l!.at).toBe(b.deaths[0]);
  expect(lossLines([l!])[0]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC; unknown: GPU connection lost; build 1\.0 abc; 1920 × 1080, tier 0, 0 MB; star system with living planet; last sent: rest \(body-trace\), passes cut apart$/);
  const all = new Losses(); for (let i = 0; i < 7; i++) all.keep({ ...l!, at: l!.at + i, message: 'at https://a.b/c in /Users/someone/x' });
  expect(all.all()).toHaveLength(5); expect(JSON.stringify(all.all())).not.toMatch(/someone|https/);
});
it('reads a damaged record as none, and keeps count in a browser that stores nothing', () => {
  localStorage.setItem('almagest.gpu.losses', '{"a":1}'); expect(new Losses().all()).toEqual([]); localStorage.setItem('almagest.gpu.losses', '[null,{"at":"x"}]'); expect(new Losses().all()).toEqual([]);
  const none = new Losses(null), one = loss(0); none.keep(one); none.keep(loss(5000)); expect(none.rest(Date.now())).toBe(0); expect(none.rest(5000)).toBe(120_000);
});
const loss = (at: number, parts: Part[] = [], reason = 'unknown'): Loss => ({ at, parts, reason, message: '', build: '', scene: 'galaxy', width: 1, height: 1, tier: 0, liveBytes: 0, sent: null });
it('rests after two losses within two minutes, not after two further apart or a test', () => {
  const rest = (now: number, ...all: Loss[]) => { const x = new Losses(null); all.forEach(l => x.keep(l)); return x.rest(now); };
  expect(rest(1000, loss(0))).toBe(0); expect(rest(20_000, loss(0), loss(20_000))).toBe(105_000); expect(rest(125_000, loss(0), loss(20_000))).toBe(0);
  expect(rest(121_000, loss(0), loss(121_000))).toBe(0); expect(rest(20_000, loss(0, [], 'destroyed'), loss(20_000))).toBe(0);
  // Two pages lose their devices to one death.
  expect(rest(1000, loss(0), loss(40))).toBe(0); expect(rest(20_030, loss(0), loss(40), loss(20_000), loss(20_030))).toBe(105_010);
  // Of three the second counts: until it is old enough there are still two.
  expect(rest(12_000, loss(0), loss(3000), loss(12_000))).toBe(116_000);
});

it('leaves out what was there at two losses within ten minutes, and says so once the picture is back', async () => {
  const b = browser(CHROME, n => n < 3 ? 32 : Infinity); await b.gpu.connect(); b.gpu.shown = { scene: 'galaxy', width: 9, height: 9, parts: ['film', 'dark matter'] }; b.gpu.parts = new Map<Part, string>([['film', 'portra'], ['dark matter', 'on']]);
  await b.draw(4); expect(b.gpu.leftOut.parts).toEqual([]); b.gpu.shown = { ...b.gpu.shown, parts: ['film'] };
  await b.draw(6); expect(b.deaths).toHaveLength(2); expect(b.gpu.leftOut.parts).toEqual(['film']); expect(b.news.at(-1)!.text).toBe('The graphics card stopped twice in two minutes.');
  await b.draw(130); expect(b.news.filter(n => n.note).map(n => n.note)).toEqual(['The picture is smaller after a graphics fault. Settings, Video: Try full size.', 'Film is left out. Choose the film again to use it.']);
  // The next page leaves it out too, until somebody asks.
  const next = new GpuContext(() => {}, () => {}, () => {}, () => {}); expect(next.leftOut.parts).toEqual(['film']); next.leftOut.ask('film'); expect(next.leftOut.parts).toEqual([]);
  expect(new GpuContext(() => {}, () => {}, () => {}, () => {}).leftOut.parts).toEqual([]);
});
it('takes a part back when it is chosen, switched off or changed, and not because the clock goes on', () => {
  const back = vi.fn(), out = new LeftOut(back), planet = (s: string) => new Map<Part, string>([['living planet', s]]);
  out.leave(['living planet'], planet('sun/world')); out.follow(planet('sun/world')); expect(out.has('living planet')).toBe(true); expect(out.line).toMatch(/drawn plain/);
  out.follow(new Map()); expect(out.has('living planet')).toBe(false); expect(back).toHaveBeenCalledWith(['living planet']); expect(out.line).toBe('');
  out.leave(['living planet'], planet('sun/world')); out.follow(planet('sun/other')); expect(out.parts).toEqual([]);
  // Known from the page before: it waits for the scene to come, and then stands for that one.
  out.leave(['living planet']); out.follow(new Map()); expect(out.parts).toEqual(['living planet']); out.follow(planet('sun/world')); out.follow(planet('sun/world')); expect(out.parts).toEqual(['living planet']); out.ask('film'); expect(out.parts).toEqual(['living planet']); out.ask('living planet'); expect(out.parts).toEqual([]);
});
