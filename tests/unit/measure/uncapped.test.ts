import { expect, it, vi } from 'vitest';
import { rates, uncapped } from '../../../tools/page/rate';
import type { RendererSession } from '../../../src/session/renderer-session';
import type { FrameTelemetry } from '../../../src/engine/frame-telemetry';

it('uses submission completion and keeps at most two frames in flight with no display callbacks', async () => {
  const stop = new AbortController(), frame = vi.fn(() => { throw Error('display clock used'); });
  vi.stubGlobal('requestAnimationFrame', frame);
  vi.stubGlobal('document', { hidden: false, addEventListener() {} });
  let active = 0, most = 0, drawn = 0;
  const device = { queue: { onSubmittedWorkDone: () => Promise.resolve().then(() => { if (active) active--; }) } };
  const session = { renderer: { device, ready: true, gpu: {}, setProfiling: vi.fn() }, camera: { width: 10, height: 10 }, markDirty: vi.fn() } as unknown as RendererSession;
  try {
    await uncapped(session, {} as HTMLCanvasElement, () => {
      expect(session.camera.width).toBe(1512);
      drawn++; most = Math.max(most, ++active);
      return {} as FrameTelemetry;
    }, stop.signal, text => { expect(text).toContain('chip unavailable'); stop.abort(); });
    expect(drawn).toBe(120);
    expect(most).toBe(2);
    expect(active).toBe(0);
    expect(frame).not.toHaveBeenCalled();
    expect(session.camera.width).toBe(10);
    expect(session.scriptedRafActive).toBe(false);
  } finally { vi.unstubAllGlobals(); }
});

it('reports a planted slow frame without filling missing chip samples', () => {
  const cost = Array(100).fill(4);
  cost[99] = 20;
  const r = rates({ cost, cpu: cost, latency: [], gpu: [], seconds: 1, drawn: 100, hidden: false }, [], []);
  expect(r.worstHundredth).toBe(50);
  expect(r.median).toBe(250);
  expect(r.gapMs?.worst).toBe(20);
  expect(r.chipMs).toBeNull();
});
