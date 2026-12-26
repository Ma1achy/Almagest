import { afterEach, expect, it, vi } from 'vitest';
import { plain, record, spread } from '../../src/app/record';
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('keeps addresses and places out of what it writes down', () => {
  expect(plain('at f (https://some.site/a/b.js?x=1:3:4) in /Users/somebody/x.ts and C:\\Users\\somebody\\y')).toBe('at f (<address>) in <path> and <path>');
});
it('tells the usual and the longest frame', () => { expect(spread([10, 12, 11, 300])).toEqual({ count: 4, median: 12, p95: 300, p99: 300, longest: 300 }); expect(spread([])).toMatchObject({ count: 0, median: null }); });
it('hands over one file with the machine, the errors and the state, and puts the console back', () => {
  vi.useFakeTimers(); const rafs: ((t: number) => void)[] = []; vi.stubGlobal('requestAnimationFrame', (f: never) => rafs.push(f)); vi.stubGlobal('screen', { width: 1, height: 2 }); vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal('navigator', { userAgent: 'a browser', hardwareConcurrency: 8 }); vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('removeEventListener', () => {}); const was = vi.spyOn(console, 'error').mockImplementation(() => {});
  const gpu = { frames: 0, faults: { refused: 1, dropped: 2, passesOut: ['look'] }, engine: { state: 'running', text: '' }, devices: 1, rebuilds: 0, reliefs: 0, renderArea: 5, adapter: { info: { vendor: 'nvidia' }, features: new Set(['timestamp-query']), limits: { maxBufferSize: 7 } } }, mine = console.error; let file = '';
  record({ gpu, lastGpuPassTimings: null, device: undefined } as never, 60, t => { file = t; });
  for (const t of [100, 120, 160]) { gpu.frames++; rafs.pop()!(t); } console.error('The device refused pass \'look\'.'); vi.advanceTimersByTime(60001);
  const r = JSON.parse(file); expect(r).toMatchObject({ seconds: 60, frameMs: { count: 2, longest: 40 }, machine: { adapter: { vendor: 'nvidia' }, features: ['timestamp-query'], adapterLimits: { maxBufferSize: 7 } } });
  expect(r.events).toEqual([{ at: 0, what: 'error', text: 'The device refused pass \'look\'.' }]); expect(r.every.at(-1)).toMatchObject({ passesOut: ['look'], dropped: 2 }); expect(console.error).toBe(mine); expect(was).toHaveBeenCalledTimes(1);
});
