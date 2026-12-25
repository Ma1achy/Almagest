// A frame that is asked for is drawn, and a view that asks for nothing rests: the real session over a renderer that draws nothing.
import { expect, it } from 'vitest';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';

type Told = { held?: boolean; dustAccumulating?: boolean; unfinished?: boolean };
function session(during: (s: RendererSession, n: number) => Told | void = () => {}) {
  const r = {
    gpu: {} as { onOpticsReady?: () => void }, drawn: 0, full: false, allowed: true, scene: true, reused: [] as boolean[],
    isGpuQueueSaturated: () => r.full, mayDraw: () => r.allowed,
    prepareEdit: (p: unknown) => r.scene ? p : null,
    render: (...a: unknown[]) => { r.reused.push(!!a[9]); return { hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0 }, dustAccumulating: false, ...during(s, ++r.drawn) }; },
  };
  const make = RendererSession as unknown as new (r: unknown, b: string, i: ReturnType<typeof defaultSessionState>) => RendererSession;
  const s: RendererSession = new make(r, 'webgpu', defaultSessionState(64, 48, 'spiral'));
  // The clock of a film: no exposure glides, so that every frame has another reason.
  s.frameSeconds = .04;
  let now = 1000;
  const turns = (n: number) => { const was = r.drawn; for (let k = 0; k < n; k++) s.frame(now += 16); return r.drawn - was; };
  return { s, r, turns };
}

it('draws one more frame for a request made while one was drawn', () => {
  const { s, turns } = session((of, n) => { if (n === 1) of.markDirty(); });
  expect(turns(1000)).toBe(2); expect(s.dirty).toBe(false);
});
it('takes a request from the renderer in the middle of its frame as well', () => {
  const { turns } = session((of, n) => { if (n === 1) of.renderer.gpu.onOpticsReady!(); });
  expect(turns(1000)).toBe(2);
});
it('gives clouds that gather over 48 frames all of them, and then rests', () => {
  expect(session((of, n) => { if (n < 48) of.markDirty(); }).turns(1000)).toBe(48);
});
it('rests over a thousand turns when nothing asks', () => {
  const { s, turns } = session(); expect(turns(1)).toBe(1);
  expect(turns(1000)).toBe(0); expect(s.wantsFrame(20000)).toBe(false);
  s.markDirty(); expect(turns(1000)).toBe(1);
});
it.each(['full', 'allowed', 'scene'] as const)('keeps the request when a frame is given up early: %s', why => {
  const { s, r, turns } = session(); turns(3); s.markDirty();
  r[why] = why === 'full'; expect(turns(50)).toBe(0); expect(s.dirty).toBe(true);
  r[why] = why !== 'full'; expect(turns(1000)).toBe(1);
});
it('keeps the request when the drawing throws', () => {
  let bad = true; const { s, r, turns } = session(() => { if (bad) throw new Error('lost'); });
  expect(() => turns(1)).toThrow('lost'); expect(s.dirty).toBe(true); bad = false; expect(turns(1000)).toBe(1); expect(r.drawn).toBe(2);
});
it('waits while shaders are missing, and draws when they were made in that very frame', () => {
  expect(session(() => ({ held: true })).turns(1000)).toBe(1);
  expect(session((of, n) => { if (n === 1) of.renderer.gpu.onOpticsReady!(); return { held: n === 1 }; }).turns(1000)).toBe(2);
});
it('lets no change of the meter alone swallow a request for new light', () => {
  const { s, r, turns } = session((of, n) => { if (n === 1) of.markDirty(); }); turns(1); expect(s.dirty).toBe(true);
  expect(turns(1000)).toBe(1); expect(r.reused).toEqual([false, false]);
});
it('goes on while the dust gathers, and no longer', () => {
  expect(session((_, n) => ({ dustAccumulating: n < 10 })).turns(1000)).toBe(10);
});

/** What the shutter does each turn until the picture is there. `full`: a frame that gathers light anew; `again`: developed once more from what is there. */
function shutter(s: RendererSession, r: { drawn: number; reused: boolean[] }, now: number, each: () => void = () => {}) {
  const from = r.drawn, asked = now; s.showAgain();
  for (let k = 0; k < 2000; k++, now += 16) { each(); if (s.pictureFrame(now, asked).keep) return { now, frames: r.reused.slice(from) }; }
  throw Error('No picture');
}
it('keeps the settled picture: one frame from the light that is there, and nothing is changed by it', () => {
  const { s, r, turns } = session((_, n) => ({ dustAccumulating: n < 10 })); turns(100); expect(s.atRest(1e6)).toBe(true); const before = r.drawn;
  const one = shutter(s, r, 1e6), two = shutter(s, r, one.now + 16);
  expect(one.frames).toEqual([true]); expect(two.frames).toEqual([true]); expect(r.drawn).toBe(before + 2);
  expect(s.dirty).toBe(false); expect(s.isRefining).toBe(false); expect(s.atRest(two.now + 16)).toBe(true); expect(turns(1000)).toBe(0);
});
it('waits for a standing view that still gathers, and keeps its last frame', () => {
  const { s, r, turns } = session((_, n) => ({ dustAccumulating: n < 40 })); turns(5); const { now } = shutter(s, r, 2000);
  expect(r.drawn).toBe(40); expect(s.atRest(now + 16)).toBe(true); expect(turns(1000)).toBe(0);
});
it('takes a view that moves at once, and settles it anew afterwards, also when it stops right there', () => {
  // As the march does it: a mean of 12 frames, whole at once in a snapshot, and begun again only when it is told to.
  let mean = 0, again = 0; const { s, r, turns } = session(() => ({ dustAccumulating: mean < 12 })), shots: boolean[] = [];
  const render = (r as unknown as { render: (...a: unknown[]) => unknown }).render; Object.assign(r, { settleAnew: () => { mean = 0; again++; }, render: (...a: unknown[]) => { shots.push(!!a[8]); mean = a[8] ? 12 : mean + 1; return render(...a); } });
  turns(100); expect(s.atRest(1e6)).toBe(true); shots.length = 0;
  s.markDirty(); const { frames } = shutter(s, r, 2000, () => s.markDirty()); expect(frames).toEqual([false]); expect(shots).toEqual([true]); expect(again).toBe(1);
  expect(turns(1000)).toBe(12); expect(shots.slice(1)).toEqual(Array(12).fill(false)); expect(s.atRest(1e6)).toBe(true);
  // At rest again, the next picture leaves the mean alone.
  shutter(s, r, 1e6); expect(again).toBe(1); expect(mean).toBe(13); expect(turns(1000)).toBe(0);
});
it('does not wait for ever for a view that never settles', () => {
  const { s, r, turns } = session(() => ({ dustAccumulating: true })); turns(5); const from = 2000, { now } = shutter(s, r, from); expect(now - from).toBeGreaterThanOrEqual(4000); expect(now - from).toBeLessThan(4100);
});
it('keeps the wish for the settled picture when a frame is given up early', () => {
  const { s, r, turns } = session(); turns(3); r.full = true; const was = r.drawn; for (let k = 0; k < 20; k++) expect(s.pictureFrame(1e6 + 16 * k, 1e6).keep).toBe(false); expect(r.drawn).toBe(was);
  r.full = false; expect(s.pictureFrame(1e6 + 400, 1e6).keep).toBe(true); expect(r.reused.at(-1)).toBe(true);
});
it('holds no picture back when the page only wants the canvas drawn once more', () => { const { s, r, turns } = session(); turns(3); s.showAgain(); expect(turns(1000)).toBe(1); expect(r.reused.at(-1)).toBe(true); });

it('is not at rest while a worker makes a part of the picture: it draws nothing meanwhile, and the shutter waits for the part', () => {
  let made = false; const { s, r, turns } = session(() => ({ unfinished: !made }));
  expect(turns(1000)).toBe(1); expect(s.atRest(1e6)).toBe(false); const before = r.drawn;
  for (let k = 0; k < 20; k++) expect(s.pictureFrame(2000 + 16 * k, 2000)).toEqual({ tel: null, keep: false });
  expect(r.drawn).toBe(before);
  // It comes and calls: one frame with it, and that is the picture.
  made = true; s.markDirty(); expect(turns(1000)).toBe(1); expect(s.atRest(1e6)).toBe(true); expect(s.pictureFrame(1e6, 1e6).keep).toBe(true);
});
it('takes a picture in the end where the part never comes', () => {
  const { s, r, turns } = session(() => ({ unfinished: true })); turns(3); const { now } = shutter(s, r, 2000); expect(now).toBeGreaterThanOrEqual(6000); expect(now).toBeLessThan(6100);
});
