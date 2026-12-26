import { expect, it } from 'vitest';
import { rig } from './rig';

const begun = (scene?: string) => { const r = rig(720, 450); r.m.attach(r.engine); r.m.settings.first = false; if (scene) r.engine.loadScene(scene); r.m.wake(); r.m.mode = 'orbit'; return r; };
it('goes to the next galaxy and back with the arrows', () => {
  const { m, engine } = begun(), was = engine.session.activeScenario.id; expect(m.state()).toEqual([engine.name(), '']);
  m.press('right'); expect(engine.session.activeScenario.id).not.toBe(was); m.press('left'); expect(engine.session.activeScenario.id).toBe(was);
  expect([m.duty().up[0], m.duty().down[0]]).toEqual(['Star system', 'Map']);
});
it('goes round the balls of a system, down to the ground and out to the galaxy', () => {
  const { m, engine, run } = begun('two-suns'), ids = engine.ids(), seen = new Set([engine.nearest()!.id]);
  for (let i = 1; i < ids.length; i++) { m.wake(); m.press('right'); expect(m.duty().right[1]).toBeNull(); run(40); seen.add(engine.nearest()!.id); }
  expect([...seen].sort()).toEqual([...ids].sort()); expect(m.duty().down[0]).toBe('Galaxy');
  engine.go(engine.targets().find(t => !t.sun)!.id); run(40); m.wake(); expect(m.duty().up[0]).toBe('Land');
  expect(m.duty().down[0]).toBe('Star system'); m.press('down'); run(60); expect(engine.nearest()!.albedo).toBeUndefined(); m.wake(); expect(m.duty().down[0]).toBe('Galaxy');
  m.press('down'); run(60); expect(engine.system).toBeFalsy();
});
it('still turns and comes nearer by keys', () => {
  const { engine, run } = begun(), c = engine.session.camera, az = c.azDeg, far = c.orbitDistance ?? c.zoom;
  run(.5, { right: 1 }); expect(c.azDeg).not.toBe(az); run(.5, { forward: 1 }); expect(c.orbitDistance ?? c.zoom).not.toBe(far);
});
