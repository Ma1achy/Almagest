/**
 * Opening a place on the page's own thread asks no maker: camera, light and level are kept, and the ground's heights wait for the pages of the workers. Here the page has its globals, and
 * whoever starts a scene, a core or a maker of places breaks.
 */
import { expect, it, vi } from 'vitest';

vi.mock('../../src/alien/old/living-ground/kit.ts', async whole => { const k = await whole<typeof import('../../src/alien/old/living-ground/kit.ts')>(); return { ...k, Scene: class { constructor() { throw new Error('A maker was asked on the page'); } } }; });
vi.mock('../../src/flora/sites/all', async whole => { const a = await whole<typeof import('../../src/flora/sites/all')>(); return { ...a, livingPlace: (id: string) => { throw new Error(`The maker of '${id}' was asked on the page`); } }; });
vi.mock('../../src/engine/wasm', async whole => { const w = await whole<typeof import('../../src/engine/wasm')>(); return { ...w, wasmCore: (name: string, _: unknown, version: string) => ({ version, here: () => true, soon: async () => {}, drop: () => {}, ask: () => { throw new Error(`The core '${name}' was asked on the page`); } }) }; });
const { NAMED } = await import('../../src/ui/by-name'), { systemFrames } = await import('../../src/photometric/body/scene'), { standingMist } = await import('../../src/kinds/standing-mist');
vi.stubGlobal('document', {}); vi.stubGlobal('Worker', class {});

it('opens every place without asking a maker, in little time', () => {
  for (const [kind, least] of [['alien-', 90], ['place-', 80], ['ground-', 25], ['atlas-', 200]] as const) {
    const all = NAMED.filter(n => n.id.startsWith(kind)); expect(all.length).toBeGreaterThanOrEqual(least); let worst = 0, who = '';
    for (const n of all) { const at = performance.now(), s = n.make(0n as never), c = n.camera(s, 1); standingMist.wanted!(s as never); const ms = performance.now() - at; if (ms > worst) { worst = ms; who = n.id; } expect(c.flyPos!.every(Number.isFinite), n.id).toBe(true); /* A whole world of the atlas leaves the angle as it is. */ if (kind !== 'atlas-') expect(c.fovYDeg, n.id).toBeGreaterThan(0); expect(n.up(s).every(Number.isFinite), n.id).toBe(true); }
    console.log('longest on the page', who, worst.toFixed(1), 'ms'); expect(worst, who).toBeLessThan(250);
  }
});
it('does not say its heights before its pages have come', () => { for (const id of ['alien-tethra', 'place-bog', 'ground-valley', 'ground-mars']) { const w = systemFrames(NAMED.find(n => n.id === id)!.make(0n as never)).solid[0]!; expect(w.waits, id).toBe(true); expect(w.height, id).toBeUndefined(); } });
