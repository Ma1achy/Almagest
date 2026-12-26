import { afterEach, describe, expect, it, vi } from 'vitest';
import { Previews } from '../../../src/ui/previews';
import { decodeStateFromHash } from '../../../src/engine/export';
import { filmDevice } from '../../../src/engine/film/device';
import { loadTable } from '../../../src/engine/film/halation';
import { rig } from './rig';

afterEach(() => vi.unstubAllGlobals());
const names = (g: ReturnType<typeof rig>) => g.m.rows().map(r => r.id);

describe('the way of the light', () => {
  it('shows eight stages, opens each, and leads the light past the lens and back', () => {
    const g = rig(), { m, session } = g;
    m.attach(g.engine); m.open('gear', { tab: m.camera!.groups().indexOf('Look') }); // The way of the light is one of the lines of Look, behind All of Look.
    m.runRow(m.rows().find(r => r.id === 'all-of')); m.runRow(m.rows().find(r => r.id === 'path'));
    expect(names(g)).toEqual(['Scene', 'Propagation', 'Optics', 'Filters', 'Exposure', 'Medium', 'Processing', 'Display'].map(x => 'step-' + x));
    session.obs.enableLensing = true;
    g.press('pass-by');
    expect([session.obs.directRadiance, session.obs.enableLensing]).toEqual([true, false]);
    expect(m.rows()[1]!.text).toBe('Passed by');
    m.act('undo'); expect([session.obs.directRadiance, session.obs.enableLensing]).toEqual([undefined, true]);
    m.act('erase'); expect(session.obs.directRadiance).toBe(true);
    m.act('erase'); expect(session.obs.directRadiance).toBeUndefined();
    for (let i = 0; i < 8; i++) { m.page!.row = i; m.runRow(); expect(m.page!.id).toBe('stage'); expect(m.rows().length).toBeGreaterThan(0); m.esc(); expect(m.page!.id).toBe('path'); }
  });
});

it('keeps the number of jets in a link', () => {
  const g = rig(); g.engine.control('jets')!.write!(5);
  expect(decodeStateFromHash(g.history.hash())!.params.jets).toBe(5);
});

it('makes only the previews that are shown, once for each view', async () => {
  for (const id of ['cinestill', 'portra', 'instant'] as const) if (!filmDevice(id).reflection) await loadTable(filmDevice(id).stock.id);
  vi.useFakeTimers();
  try {
    vi.stubGlobal('document', { hidden: false, createElement: () => ({ getContext: () => ({ putImageData() {} }) }) });
    vi.stubGlobal('ImageData', class {});
    const g = rig(), made: string[] = [], session = Object.create(g.session, { backend: { value: 'webgpu' } });
    Object.assign(session.renderer, { isGpuQueueSaturated: () => false, renderFilmPreview: async (_p: unknown, _c: unknown, o: { filmDevice: string }) => { made.push(o.filmDevice); return { width: 4, height: 4, pixels: new Uint8ClampedArray(64) }; } });
    session.dirty = false;
    let open = true;
    const p = new Previews(session, () => {}); p.live = () => open;
    expect(p.film('cinestill')).toBeUndefined();
    // The list moved on before anything was made.
    vi.advanceTimersByTime(200); p.film('portra'); p.film('instant');
    await vi.advanceTimersByTimeAsync(3000);
    expect(made).toEqual(['portra', 'instant']);
    session.dirty = false; expect(p.film('portra')).toBeDefined(); await vi.advanceTimersByTimeAsync(2000);
    expect(made.length).toBe(2);
    // Another film in the camera changes none of them; the viewer waits only while they are made.
    session.obs.filmDevice = 'cinestill'; session.obs.filmSeconds = 9; p.film('portra'); await vi.advanceTimersByTimeAsync(2000); expect(made.length).toBe(2); expect(p.busy).toBe(false);
    session.camera.zoom *= 2; p.film('portra'); await vi.advanceTimersByTimeAsync(200); expect(p.busy).toBe(false); session.dirty = true; await vi.advanceTimersByTimeAsync(1000); expect(made.length).toBe(2); expect(p.busy).toBe(false);
    expect(p.film('portra')).toBeDefined(); open = false; await vi.advanceTimersByTimeAsync(2000);
    expect(made.length).toBe(2);
  } finally { vi.useRealTimers(); }
});
