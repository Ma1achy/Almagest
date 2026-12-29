import { describe, expect, it } from 'vitest';
import { packHalf2x16AsU32, RADIATIVE_SPLAT_3D_FLOATS as N, Word } from '../../../src/photometric/types';
import { cameraEye } from '../../../src/core/camera';
import { places } from '../../../src/universe/systems/orbit';
import { rig } from '../interface/rig';
import { len, type V3 } from '../../../src/ui/travel';
import { luminosity, stars } from '../../../src/universe/systems/record';
import { MOST_EVER } from '../../../src/photometric/body/system';

const DAY = 86400000;
describe('a system of its own in the engine', () => {
  it('opens from a seed, is flown through and left, and leaves nothing behind', () => {
    const { engine, session, run } = rig();
    engine.loadScene('system:7'); expect(engine.record!.spec.seed).toBe(7); expect(engine.system!.spheres.length).toBeLessThanOrEqual(MOST_EVER);
    const moon = engine.record!.bodies.find(b => b.kind === 'moon') ?? engine.record!.bodies.find(b => b.kind === 'planet')!;
    engine.go(moon.id); run(20); expect(engine.name()).toBe(engine.targets().find(t => t.id === moon.id)!.name); expect(engine.targets().length).toBe(engine.record!.bodies.length);
    engine.go('galaxy'); run(20); expect(engine.system).toBeNull(); expect(session.renderer.bodies).toBeNull(); expect(session.starSystem.system).toBeNull();
  });
  it('gives every star of the galaxy its own, and arrives there', () => {
    const { engine, session, run } = rig(720, 450, 'milky_way'); engine.setMode('fly');
    const eye = cameraEye(session.camera) as V3, back = engine.axes()[2], at = eye.map((x, i) => x - back[i]! * .05) as V3, star = new Float32Array(N), w = new Uint32Array(star.buffer);
    star.set(at.map((x, i) => x + i * 1e-6)); star[Word.log_amp] = Math.log(Math.expm1(3e-6)); w[Word.spec01] = packHalf2x16AsU32(9.6, .1); w[Word.seed_id] = 12345;
    Object.assign(session.renderer, { heldStars: () => [star] });
    const hit = engine.aheadStar()!; expect(hit.word).toBe(12345); expect(hit.light).toBeCloseTo(3, 1);
    expect(engine.starAt(5, 5)).toBeNull(); engine.goStar(hit);
    const s = engine.record!, first = s.spec.seed; expect(luminosity(stars(s)[0]!)).toBeGreaterThan(3e26);
    // Far off the galaxy's own point is the star; near by its system is. Never both, never neither.
    let changes = 0, was = false; for (let i = 0; i < 700 && engine.trip; i++) { run(1 / 30); session.starSystem.update(); const now = !!session.renderer.bodies; if (now !== was) changes++; was = now; }
    expect(changes).toBe(1); expect(was).toBe(true); expect(engine.trip).toBeNull(); expect(engine.kind()).not.toBe('Star system');
    engine.go('galaxy'); run(20); engine.setMode('fly'); expect(session.starSystem.ofStar(hit).seed).toBe(first); expect(session.starSystem.ofStar({ ...hit, word: 12346 }).seed).not.toBe(first);
  });
  it('is kept in a link with its changes, its time and the place in it', () => {
    const { engine, session, run } = rig(); engine.loadScene('system:3');
    const p = engine.record!.bodies.find(b => b.kind === 'planet')!, size = engine.valuesOf(p.id).find(v => v.path.endsWith('radius'))!, was = p.radius;
    engine.setValue(size, Number(size.value) * 1.5); engine.setValue(engine.valuesOf(p.id)[0]!, 'Home'); engine.toDate(Date.UTC(2031, 2, 3)); engine.go(p.id); run(20);
    const link = engine.history.hash(), over = engine.over(engine.sphere(p.id)!), kept = JSON.parse(JSON.stringify(engine.saved()));
    engine.loadScene('spiral'); expect(engine.record).toBeNull(); expect(engine.history.open(link)).toBe(true);
    const now = engine.record!.bodies.find(b => b.id === p.id)!; expect(now.radius / was).toBeCloseTo(1.5, 6); expect(now.name).toBe('Home'); expect(engine.time().text).toContain('2031'); expect(engine.over(engine.sphere(p.id)!).height / over.height).toBeCloseTo(1, 5);
    engine.loadScene('spiral'); expect(engine.restore(kept)).toBe(true); expect(engine.name()).toBe('Home');
    engine.setValue(engine.valuesOf(p.id).find(v => v.path.endsWith('radius'))!, undefined); expect(engine.record!.bodies.find(b => b.id === p.id)!.radius).toBe(was); engine.history.undo(); expect(engine.record!.bodies.find(b => b.id === p.id)!.radius / was).toBeCloseTo(1.5, 6); expect(session.obs).toBeTruthy();
    for (const bad of [null, {}, { seed: -1 }, { seed: 1, mass: 1, age: 1, metals: 0, at: [0, 0] }]) { engine.loadScene('spiral'); engine.putExtra({ system: bad, moment: '0' } as never); expect(engine.record).toBeNull(); }
  });
  it('follows what one turns about while time runs', () => {
    const { engine, session, run } = rig(); engine.loadScene('system:4'); const p = engine.record!.bodies.filter(b => b.kind === 'planet').at(-1)!; engine.go(p.id); run(20);
    const off = () => { const s = engine.sphere(p.id)!, e = engine.over(s).height; return e; }, h = off(); engine.toDate(Date.UTC(2026, 0, 1) + 400 * DAY); expect(off() / h).toBeCloseTo(1, 3);
    expect(engine.about?.id).toBe(p.id); const at = places(engine.record!, session.clock.now).get(p.id)!; expect(len(at as V3)).toBeGreaterThan(1e10);
  });
  it('has its orbits, belts and names for the map', () => {
    const { engine, run } = rig(); engine.loadScene('system:3'); const m = engine.systemMap()!; expect(m.orbits.length).toBeGreaterThan(5); expect(m.bodies.length).toBe(engine.record!.bodies.length);
    for (const o of m.orbits.filter(o => o.kind === 'planet')) { const at = m.bodies.find(b => b.id === o.id)!.at, near = Math.min(...o.points.map(p => Math.hypot(...p.map((x, i) => x - at[i]!)))); expect(near / len(at)).toBeLessThan(.12); }
    engine.openMap(); run(20); engine.toStep(1); run(20); expect(engine.rings().length).toBe(m.orbits.filter(o => ['planet', 'star'].includes(o.kind)).length); for (const [, r] of engine.rings()) expect(r(.6).every(Number.isFinite)).toBe(true); engine.closeMap(); run(20);
  });
});
