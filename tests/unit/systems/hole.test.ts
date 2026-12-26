import { describe, expect, it } from 'vitest';
import { rig } from '../interface/rig';
import { len, unit, type V3 } from '../../../src/ui/travel';
import { PLACES } from '../../../src/ui/places';
import { FEEDING, SHADOW_RG } from '../../../src/universe/systems/hole';
import { flaresAt, spotsSeen } from '../../../src/photometric/body/star';
import { gravityM } from '../../../src/photometric/body/hole/index';
import { cameraPlace } from '../../../src/core/camera';
import { convert } from '../../../src/core/frames';

const eyeOf = (r: ReturnType<typeof rig>) => convert(cameraPlace(r.session.camera, r.session.flightFrames()), r.engine.system!.frame).offset as V3;
describe('ready scenes at a star or a hole', () => {
  it('opens a hole at each height above its disc', () => {
    for (const p of PLACES.filter(p => p.system.fed && !p.view)) {
      const r = rig(); r.engine.loadScene(p.id); const s = r.engine.system!.spheres[0]!, eye = eyeOf(r), up = s.hole!.axes.slice(6, 9), d = unit(eye);
      expect(Math.asin(d[0] * up[0]! + d[1] * up[1]! + d[2] * up[2]!) * 180 / Math.PI).toBeCloseTo(p.above, 3); expect(len(eye) / gravityM(p.system.mass)).toBeCloseTo(p.radii * SHADOW_RG, 2);
      expect(r.engine.name()).toBe('Black hole'); expect(r.engine.kind()).toBe('Black hole');
    }
  });
  it('lets its mass and feeding rate be changed, keeps them in a link, and more is hotter', () => {
    const r = rig(), e = r.engine; e.loadScene('black-hole'); const rate = e.valuesOf('A').find(v => v.path === 'A.fed.eddington')!, was = e.record!.bodies[0]!.temperature;
    expect(Number(rate.value) * rate.scale).toBeCloseTo(FEEDING, 12); e.setValue(rate, Number(rate.value) * 16); const b = e.record!.bodies[0]!; expect(b.temperature / was).toBeCloseTo(2, 6); expect(e.system!.spheres[0]!.hole!.disc.eddington).toBeCloseTo(16 * FEEDING, 12);
    const kept = JSON.parse(JSON.stringify(e.saved())); e.loadScene('spiral'); expect(e.record).toBeNull(); expect(e.restore(kept)).toBe(true); expect(e.record!.bodies[0]!.fed!.eddington).toBeCloseTo(16 * FEEDING, 12);
    e.setValue(e.valuesOf('A').find(v => v.path === 'A.mass')!, 1e8); expect(e.record!.bodies[0]!.radius / (SHADOW_RG * gravityM(1e8))).toBeCloseTo(1, 9);
    e.openMap(); r.run(20); expect(e.globe().lines).toEqual([]); for (const k of [0, 1]) { e.toStep(k); r.run(20); expect(len(eyeOf(r)) / e.record!.bodies[0]!.radius).toBeGreaterThan(5); } e.closeMap(); r.run(20);
    e.go('galaxy'); r.run(20); expect(e.system).toBeNull();
  });
  it('comes to a star itself, and to a red dwarf while it flares on the near side', () => {
    const r = rig(); r.engine.loadScene('sun-like-star'); expect(r.engine.kind()).toBe('Yellow star');
    r.engine.loadScene('red-dwarf-flare'); const s = r.engine.system!.spheres.find(x => x.id === 'A')!, t = r.session.clock.now, f = flaresAt(s.star!, s.temperatureK, spotsSeen(s.star!, s.temperatureK, t).spots, t)[0]!; expect(f.share).toBeGreaterThan(.5);
    const at = [0, 1, 2].map(i => f.at[0] * s.star!.axes[i]! + f.at[1] * s.star!.axes[3 + i]! + f.at[2] * s.star!.axes[6 + i]!), e = unit(eyeOf(r).map((x, i) => x - s.position[i]!) as V3); expect(at[0]! * e[0] + at[1]! * e[1] + at[2]! * e[2]).toBeGreaterThan(.9);
  });
  it('comes to a jet of a young star once the clusters are known, and the slider takes them all away', () => {
    const r = rig(), young = [{ x: 1, y: .5, z: .01, radius: .002, kind: 1, logAge: 6.2 }]; r.engine.loadScene('young-star-jets'); expect(r.session.params.jets).toBe(8); r.run(.2); expect(r.session.camera.mode).toBe('orbit');
    Object.assign(r.session.renderer, { getStructureAnchors: () => young }); r.run(.2); const p = r.session.camera.flyPos as V3; expect(r.session.camera.mode).toBe('fly'); expect(Math.hypot(p[0] - 1, p[1] - .5, p[2] - .01)).toBeLessThan(.01);
    const slider = r.engine.control('jets')!; expect(slider.read!()).toBe(8); r.engine.loadScene('spiral'); expect(r.session.params.jets ?? 0).toBe(0);
  });
});
