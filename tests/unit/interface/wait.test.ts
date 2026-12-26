import { describe, expect, it, vi } from 'vitest';
import { Files, type Listed } from '../../../src/app/files';
import type { Progress } from '../../../src/app/progress';
import { Wait } from '../../../src/ui/wait';
import { rig } from './rig';

const list: Listed[] = [['assets/engine-AAAAAAAA.js', 6000, 2e6, 1, ''], ['assets/catalogue-worker-BBBBBBBB.js', 3000, 1e6, 1, ''], ['assets/cinestill-CCCCCCCC.js', 900, 4e5, 0, 'halation/cinestill']];
/** A server that sends `piece` bytes every `ms`, and fails the first `bad` answers for a file. */
function slow(piece: number, ms: number, bad: Record<string, number> = {}, cut = 0) {
  const asked: string[] = [];
  const get = (async (url: string) => {
    asked.push(url); const f = list.find(x => '/' + x[0] === url)!, fails = (bad[url] ?? 0) > 0; if (fails) bad[url]!--;
    if (fails && !cut) return new Response('gone', { status: 404 });
    let left = f[1];
    return new Response(new ReadableStream({ async pull(c) { await new Promise(r => setTimeout(r, ms)); if (fails && f[1] - left >= cut) return c.error(new Error('Connection lost')); const n = Math.min(piece, left); left -= n; c.enqueue(new Uint8Array(n)); if (!left) c.close(); } }, { highWaterMark: 0 }));
  }) as unknown as typeof fetch;
  return { get, asked };
}
const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe('the bar of the first visit', () => {
  it('is there at once, never runs back, counts true megabytes, and goes with the first true picture', async () => {
    vi.useFakeTimers();
    try {
      const w = new Wait(() => performance.now(), store()), seen: number[] = [], words = new Set<string>(); w.begin();
      expect(w.bar).toMatchObject({ word: 'Loading', share: 0 });
      const look = () => { const b = w.bar; if (b) { seen.push(b.share); words.add(b.word); } }, said: Progress[] = [];
      const files = new Files(list, '/', p => { said.push(p); w.hear(p); look(); }, slow(300, 100).get), here = files.first();
      await vi.advanceTimersByTimeAsync(1050);
      const [mb, all] = said.at(-1)!.megabytes!; expect(all).toBe(3); expect(mb).toBeGreaterThan(1.7); expect(mb).toBeLessThan(2.2);
      await vi.advanceTimersByTimeAsync(3000); await here; expect(said.at(-1)).toMatchObject({ done: 3e6, of: 3e6 });
      // Shaders are asked for bit by bit: more to do must not take back what is done.
      for (let i = 0; i <= 10; i++) { w.hear({ step: 'prepare', done: i, of: 4 + i * 5 }); w.hear({ step: 'make', done: i / 10, of: 1 }); look(); await vi.advanceTimersByTimeAsync(300); }
      expect(w.bar!.share).toBeLessThan(1); expect([...words]).toEqual(['Loading', 'Making the galaxy', 'Preparing']);
      expect(seen.every((s, i) => !i || s >= seen[i - 1]!)).toBe(true);
      // The picture stands but has not come to rest: the bar goes on, and is not full however long that takes.
      const before = w.bar!.share; w.stands(); expect(w.bar!.share).toBeCloseTo(before, 6); let last = before;
      for (let i = 0; i < 20; i++) { await vi.advanceTimersByTimeAsync(800); const now = w.bar!.share; expect(now).toBeGreaterThan(last); expect(now).toBeLessThan(.99); last = now; }
      w.opens(); expect(w.bar!.share).toBe(1); w.stop(); expect(w.bar).toBe(null);
    } finally { vi.useRealTimers(); }
  });
  it('tells which file failed, and Retry goes on from what is there', async () => {
    vi.useFakeTimers();
    try {
      const w = new Wait(() => performance.now()), s = slow(1500, 50, { '/assets/engine-AAAAAAAA.js': 3 }, 3000); w.begin();
      const files = new Files(list, '/', p => w.hear(p), s.get); let here = false; void files.first().then(() => { here = true; });
      await vi.advanceTimersByTimeAsync(10_000);
      const b = w.bar!; expect(b.failed!.file).toBe('engine.js'); expect(here).toBe(false); expect(s.asked.length).toBe(4);
      const before = b.share; expect(before).toBeGreaterThan(0);
      b.failed!.retry(); await vi.advanceTimersByTimeAsync(1000);
      expect(here).toBe(true); expect(w.bar!.failed).toBeUndefined(); expect(w.bar!.share).toBeGreaterThan(before);
      // The other file was not asked for again.
      expect(s.asked.filter(u => u.includes('worker')).length).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});

describe('the first screen', () => {
  const at = () => { const g = rig(), softly: boolean[] = []; g.m.out.unveil = x => { softly.push(x); }; return { ...g, softly }; };
  it('holds only the mark and the bar, answers to nothing, and opens once when the whole picture is at rest', () => {
    const { m, engine, clock, draw, dots, hold, softly } = at(), pass = (ms: number) => { clock.now += ms; m.tick(); };
    m.begin(); m.attach(engine); const eye = structuredClone(engine.session.camera);
    m.hear({ step: 'load', done: 1, of: 2 });
    for (const key of ['Enter', 'KeyM', 'KeyC', 'Slash', 'KeyH', 'Space']) hold(key); m.pick([300, 300]); m.wake(); m.turn('camera'); expect(m.awake || !!m.page || engine.mapped || m.hidden).toBe(false);
    expect(draw().zones).toEqual([]); expect(engine.session.camera).toEqual(eye);
    // Everything drawn stands in the middle; the dark edge about it, seen through, does not count.
    const lit = [...dots.data].flatMap((c, i) => c >>> 24 > 127 ? [[i % dots.w, Math.floor(i / dots.w)]] : []); expect(lit.length).toBeGreaterThan(50);
    for (const [x, y] of lit) { expect(Math.abs(x! - dots.w / 2)).toBeLessThan(50); expect(Math.abs(y! - dots.h / 2)).toBeLessThan(30); }
    m.stands(); pass(3000); expect(m.opening).toBe('shut'); m.reveal(); m.reveal(); expect(m.opening).toBe('fading'); pass(500); expect(m.opening).toBe('fading'); pass(401);
    expect(m.opening).toBeNull(); expect(softly).toEqual([true, false]); m.wake(); expect(m.awake).toBe(true);
  });
  it('opens after a while on a machine whose picture never rests, and at once when something fails', () => {
    const a = at(); a.m.begin(); a.m.stands(); a.clock.now += 11_900; a.m.tick(); expect(a.m.opening).toBe('shut'); a.clock.now += 200; a.m.tick(); expect(a.m.opening).toBe('fading');
    const b = at(); b.m.begin(true); b.m.opened(); expect(b.m.opening).toBeNull(); expect(b.softly).toEqual([false]);
  });
  it('is the same with files that are here already: the bar begins where they leave it', () => {
    let t = 0; const s = store(), one = new Wait(() => t, s); one.begin();
    t = 1000; one.hear({ step: 'load', done: 1, of: 1 }); one.hear({ step: 'make', done: 0, of: 1 }); t = 7000; one.hear({ step: 'make', done: 1, of: 1 }); one.hear({ step: 'prepare', done: 50, of: 50 }); t = 8000; one.stands();
    const w = new Wait(() => t, s); w.begin(true); t += 20; w.hear({ step: 'load', done: 1, of: 1 }); expect(w.bar!.word).toBe('Making the galaxy'); expect(w.bar!.share).toBeCloseTo(1 / 17, 2);
  });
  it('names a file that fails, with Retry', () => { const { m, draw } = at(); let n = 0; m.begin(); m.hear({ step: 'load', done: 0, of: 1, failed: { file: 'boot.js', retry: () => { n++; } } }); const z = draw(); z.zones.find(x => x.id === 'retry-file')!.act(); expect(n).toBe(1); expect(z.said).toContain('boot.js did not load'); });
});

describe('after the first true picture', () => {
  it('opens no bar for anything, however long it takes', () => {
    const { m, engine, clock, draw } = rig(), stop = vi.spyOn(m.wait, 'hear');
    m.begin(); clock.now += 100; m.stands(); m.reveal(); m.attach(engine); clock.now += 1000; m.tick(); expect(m.opening).toBeNull();
    const still = () => { m.tick(); const z = draw(); expect(m.wait.bar).toBe(null); expect(z.said).not.toMatch(/Loading|Making|Preparing/); };
    // Every step there is, alone and together, begun, half done, never finished.
    for (const step of ['load', 'make', 'prepare'] as const) for (const done of [0, .1, .5, .99]) {
      m.hear({ step, done, of: 1, ...(step === 'load' ? { megabytes: [done, 1] as [number, number] } : {}) });
      for (const ms of [0, 499, 2, 9000, 60_000]) { clock.now += ms; still(); }
    }
    for (const awake of [false, true]) { if (awake) m.wake(); engine.loadScene('barred'); m.hear({ step: 'make', done: 0, of: 1 }); clock.now += 700; still(); engine.loadScene('two-suns'); clock.now += 700; still(); }
    expect(stop).toHaveBeenCalled();
  });
  it('lets a failed file speak once, with Retry, and be quiet when it is not needed any more', async () => {
    vi.useFakeTimers();
    try {
      const { m, engine, draw } = rig(), url = '/assets/cinestill-CCCCCCCC.js', bad = { [url]: 3 }, s = slow(300, 10, bad); m.attach(engine);
      let said = 0; const files = new Files(list, '/', p => { if (p.failed) said++; m.hear(p); }, s.get); let here = 0;
      void files.named('halation/cinestill').then(() => { here++; }); await vi.advanceTimersByTimeAsync(60_000);
      expect(said).toBe(1); expect(draw().said).toContain('cinestill.js did not load'); expect(draw().zones.some(z => z.id === 'retry-file')).toBe(true);
      m.wake(); expect(draw().zones.some(z => z.id === 'mode-fly')).toBe(true);
      // Another film is in the camera; then this one again, which is asked for anew without a word.
      expect(m.wait.forget()).toBe(true); expect(m.wait.bar).toBe(null);
      void files.named('halation/cinestill').then(() => { here++; }); await vi.advanceTimersByTimeAsync(1000);
      expect(here).toBe(2); expect(m.wait.bar).toBe(null); expect(said).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});
