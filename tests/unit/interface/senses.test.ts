import { expect, it } from 'vitest';
import { rig } from './rig';

const rows = (scene: string, on: boolean) => { const r = rig(); r.session.senses = on; r.m.attach(r.engine); if (scene !== 'galaxy') r.engine.loadScene(scene); r.run(5); r.m.settings.first = false; r.m.wake(); r.m.open('colours'); return { r, names: () => { r.m.touch(); return r.m.rows().map(x => x.name); } }; };
it('offers echoes and laser among the colours, by a world only, and not until it is asked for', () => {
  expect(rows('system:3', false).names()).not.toContain('See by'); expect(rows('galaxy', true).names()).not.toContain('See by');
  const { r, names } = rows('system:3', true), k = r.engine.control('sense')!; expect(names()).toContain('See by'); expect(names()).not.toContain('Key on the picture');
  k.write!('sound'); expect(names()).toContain('Time after the knock'); k.write!('laser'); expect(names()).not.toContain('Time after the knock'); expect(names()).toContain('Key on the picture');
  k.write!('light'); expect(r.session.obs.sense).toBeUndefined();
});
