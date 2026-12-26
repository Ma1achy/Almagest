import { expect, it, vi } from 'vitest';
import { RendererSession, defaultSessionState } from '../../../src/session/renderer-session';
import { rig } from './rig';

/** The real session over a renderer that says a shader is still being compiled. */
function page() {
  const r = { gpu: {} as { onOpticsReady?: () => void }, drawn: 0, preparing: true, isGpuQueueSaturated: () => false, mayDraw: () => true, prepareEdit: (p: unknown) => p, render: () => { r.drawn++; return { hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0 }, dustAccumulating: false, unfinished: r.preparing, preparing: r.preparing }; } };
  const make = RendererSession as unknown as new (r: unknown, b: string, i: ReturnType<typeof defaultSessionState>) => RendererSession, s = new make(r, 'webgpu', defaultSessionState(64, 48, 'spiral')); s.frameSeconds = .04;
  return { r, s, turn: (n: number) => { for (let i = 0; i < n; i++) s.frame(performance.now()); } };
}
it('the page sleeps while a shader is compiled, is not at rest, and draws once more when it is there', () => {
  const { r, s, turn } = page(); turn(60); const early = r.drawn; expect(early).toBeGreaterThan(0);
  turn(400); expect(r.drawn).toBe(early); expect(s.wantsFrame(performance.now())).toBe(false); expect(s.atRest(performance.now())).toBe(false);
  r.preparing = false; r.gpu.onOpticsReady!(); turn(400); expect(r.drawn).toBeGreaterThan(early); expect(r.drawn).toBeLessThan(early + 60);
  const late = r.drawn; turn(200); expect(r.drawn).toBe(late); expect(s.atRest(performance.now())).toBe(true);
});
it('the word comes after a while and goes with the shader, and neither asks for the scene again', () => {
  const now = vi.spyOn(performance, 'now'); let t = 1000; now.mockImplementation(() => t);
  try {
    const { engine } = rig(), tel = { preparing: true } as never, s = engine.session; let told = 0; const was = engine.onChange; engine.onChange = () => { told++; was(); };
    s.lastTelemetry = tel; engine.pass(.01); s.dirty = false; expect(engine.preparing).toBe(false);
    t += 700; engine.pass(.01); expect(engine.preparing).toBe(true); expect(told).toBe(1); expect(s.dirty).toBe(false);
    t += 5000; engine.pass(.01); expect(told).toBe(1); s.lastTelemetry = { preparing: false } as never; engine.pass(.01); expect(engine.preparing).toBe(false); expect(told).toBe(2); expect(s.dirty).toBe(false);
  } finally { now.mockRestore(); }
});
