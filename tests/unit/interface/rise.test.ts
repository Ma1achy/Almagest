import { expect, it } from 'vitest';
import { STILL } from '../../../src/ui/controls/pilot';
import { rig } from './rig';

it.each([['barred', 'touch-jump', 1], ['barred', 'touch-down', -1], ['system:3', 'touch-jump', 1], ['system:3', 'touch-down', -1]] as const)('in %s %s moves the eye while it is held', (scene, id, way) => {
  const r = rig(234, 506, scene === 'barred' ? scene : 'spiral'); r.m.attach(r.engine); if (scene !== 'barred') r.engine.loadScene(scene);
  r.run(2); r.m.settings.first = false; r.m.wake(); r.m.hands.use('touch'); r.m.turn('fly');
  const eye = () => JSON.stringify([r.session.camera.flyPos, r.session.camera.place?.at.offset]), was = eye(), z = r.draw().zones.find(x => x.id === id)!;
  let t = r.clock.now, rises = 0; const frames = (n: number) => { for (let k = 0; k < n; k++) { t += 16; r.m.hands.frame(t, s => { const up = s.axes.rise ?? 0; if (up) { rises++; expect(Math.sign(up)).toBe(way); } r.engine.step({ ...STILL, up }, 1 / 120); }); } };
  r.m.hands.frame(t, () => {}); z.hold!(true, t); frames(30); expect(rises).toBeGreaterThan(50); expect(eye()).not.toBe(was);
  z.hold!(false, t); frames(2); rises = 0; frames(10); expect(rises).toBe(0);
});
