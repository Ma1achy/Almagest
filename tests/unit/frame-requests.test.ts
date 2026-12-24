// A frame that is asked for is drawn, and a view that asks for nothing rests: the real session over a renderer that draws nothing.
import { expect, it } from 'vitest';
import { RendererSession, defaultSessionState } from '../../src/session/renderer-session';

type Told = { held?: boolean; dustAccumulating?: boolean };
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
