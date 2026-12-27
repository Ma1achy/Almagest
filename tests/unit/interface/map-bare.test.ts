import { expect, it } from 'vitest';
import { rig } from './rig';

/** The session draws with the bare engine: no photograph, only the flat host, which draws with the camera as it is. */
function bare() {
  const r = rig(720, 450), e = r.engine;
  r.m.attach(e); e.loadScene('system:1719'); r.run(5);
  const drawn: unknown[] = [];
  Object.assign(r.session.renderer, { bare: true, isGpuQueueSaturated: () => false, drawnSize: { width: 64, height: 40 },
    flat: { numbers: {}, render: (visit: typeof r.session) => { drawn.push(structuredClone(visit.camera)); return { held: false, unfinished: false, waiting: false, stands: true }; } } });
  return { ...r, drawn };
}

it('lays the map over the bare picture with the camera that drew it, not the photograph or a film', () => {
  const r = bare(), e = r.engine, s = r.session;
  s.obs.filmDevice = 'portra';
  r.m.wake(); r.m.act('map'); e.toStep(1); s.markDirty(); s.frame(0);
  expect(r.drawn).toHaveLength(1);
  expect(e.view()).toBe(s.camera);
  expect(e.drawnCamera()).toEqual(r.drawn[0]);
  const t = e.targets().find(t => t.at)!;
  expect(t).toBeDefined();
  const said: string[] = [], text = r.dots.text.bind(r.dots);
  r.dots.text = ((words: string, x: number, y: number, c?: number) => { said.push(words); return text(words, x, y, c); }) as typeof r.dots.text;
  r.m.point(t.at!); r.draw();
  expect(r.m.mapPick?.id).toBe(t.id);
  expect(said).toContain(t.name);
});

it('forgets the last picture shown when the engine changes', () => {
  const r = bare(), s = r.session;
  s.markDirty(); s.frame(0);
  expect(s.shownCamera).toBeDefined();
  Object.assign(s.renderer, { setBare() {} });
  s.setBare(false);
  expect(s.shownCamera).toBeUndefined();
  expect(s.shownBodies).toBeUndefined();
});
