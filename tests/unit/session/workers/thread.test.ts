/** Opening an old place on the page's own thread asks no maker: camera, sun, opening and size are kept, and the ground's heights wait for the pages of the workers. Here the page has its globals, and whoever starts a scene or a core breaks. */
import { expect, it, vi } from 'vitest';

vi.mock('../../../../src/makers/alien/living-ground/kit.ts', async whole => { const k = await whole<typeof import('../../../../src/makers/alien/living-ground/kit.ts')>(); return { ...k, Scene: class { constructor() { throw new Error('A maker was asked on the page'); } } }; });
vi.mock('../../../../src/makers/made/living-ground/kit.ts', async whole => { const k = await whole<typeof import('../../../../src/makers/made/living-ground/kit.ts')>(); return { ...k, Scene: class { constructor() { throw new Error('A maker was asked on the page'); } } }; });
vi.mock('../../../../src/core/wasm', async whole => { const w = await whole<typeof import('../../../../src/core/wasm')>(); return { ...w, wasmCore: (name: string, _: unknown, version: string) => ({ version, here: () => true, soon: async () => {}, drop: () => {}, ask: () => { throw new Error(`The core '${name}' was asked on the page`); } }) }; });

vi.mock('../../../../src/makers/flora/sites/all', async whole => { const a = await whole<typeof import('../../../../src/makers/flora/sites/all')>(); return { ...a, livingPlace: (id: string) => { throw new Error(`The maker of '${id}' was asked on the page`); } }; });

const { NAMED } = await import('../../../../src/ui/search/by-name'), { standingMist } = await import('../../../../src/kinds/standing-mist/world');
const { ALIENS } = await import('../../../../src/makers/alien/places/index');
const { alienCamera, alienWorld } = await import('../../../../src/makers/alien/places/worlds');
const { MADE, WORKS, systems, openNamed } = await (async () => {
  const { livingSphere, systemFrames } = await import('../../../../src/engine/worlds/scene');
  const { WORLDS } = await import('../../../../src/kinds/planet/living/record');
  const { PICTURED, madeStage } = await import('../../../../src/makers/made/stage');
  const { workNamed, workStage } = await import('../../../../src/makers/made/works/stage');
  return {
    MADE: await import('../../../../src/makers/made/pictures').then(m => m.PICTURES.filter(p => !m.TOO_LARGE.includes(p[0]))),
    WORKS: (await import('../../../../src/makers/made/works/index')).WORKS,
    systems: systemFrames,
    openNamed: (id: string) => id.startsWith('made ') && PICTURED(id.slice(5)) ? madeStage(id.slice(5), (sid, at, radiusM) => livingSphere(WORLDS.wet, sid, at, radiusM)) : workNamed(id) ? workStage(workNamed(id)!, livingSphere) : null,
  };
})();
vi.stubGlobal('document', {}); vi.stubGlobal('Worker', class {});

it('buildings, streets, stations, craft and instruments', () => {
  for (const id of [...MADE.map(p => `made ${p[0]}`), ...WORKS.map(w => `work ${w}`)]) { const s = openNamed(id); expect(s?.look, id).toBeTruthy(); expect(s!.look!.eye.every(Number.isFinite), id).toBe(true); expect(systems(s!).solid.length, id).toBeGreaterThan(0); }
});
it('alien places, with those of other peoples', () => {
  for (const id of ALIENS) { const s = alienWorld({ id }), c = alienCamera(s, { id }); expect(c.flyPos!.every(Number.isFinite), id).toBe(true); expect(c.fovYDeg, id).toBeGreaterThan(0); }
});
it('the heights of an alien place are not said before its pages have come', () => { const w = systems(alienWorld({ id: ALIENS[0]! })).solid[0]!; expect(w.waits).toBe(true); expect(w.height).toBeUndefined(); });
it('opens every place from its records without building any ground', async () => {
  const asked: string[] = [];
  const relief = await import('../../../../src/kinds/planet/land/ground/relief');
  const work = [vi.spyOn(relief, 'world'), vi.spyOn(relief, 'sheet'), vi.spyOn(relief, 'groundHeight')];
  for (const [kind, least] of [['alien-', 90], ['place-', 80], ['ground-', 25], ['atlas-', 200]] as const) {
    const all = NAMED.filter(n => n.id.startsWith(kind)); expect(all.length).toBeGreaterThanOrEqual(least);
    for (const n of all) try {
      const s = n.make(0n as never), c = n.camera(s, 1);
      standingMist.wanted!(s as never);
      expect(c.flyPos!.every(Number.isFinite), n.id).toBe(true);
      if (kind !== 'atlas-') expect(c.fovYDeg, n.id).toBeGreaterThan(0);
      expect(n.up(s).every(Number.isFinite), n.id).toBe(true);
    } catch (e) { asked.push(`${n.id}: ${(e as Error).message}`); }
    for (const maker of work) expect(maker, kind).not.toHaveBeenCalled();
  }
  // All of them at once, not the first alone.
  for (const maker of work) maker.mockRestore();
  expect(asked).toEqual([]);
});
it('does not say its heights before its pages have come', () => { for (const id of ['alien-tethra', 'place-bog', 'ground-valley', 'ground-mars']) { const w = systems(NAMED.find(n => n.id === id)!.make(0n as never)).solid[0]!; expect(w.waits, id).toBe(true); expect(w.height, id).toBeUndefined(); } });
