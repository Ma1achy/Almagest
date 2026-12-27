/** Unified moving: flying and walking as one mode, double Space / jump toggle with gravity fall, ratio speed wheel & Shift & near-ground easing, ground-only landing under one, and touch + gamepad parity. */
import { describe, expect, it } from 'vitest';
import { ACTIONS } from '../../../src/ui/controls/actions';
import { STEP_MS, type Event, type Said } from '../../../src/ui/controls/hands';
import { STILL } from '../../../src/ui/controls/pilot';
import { MODES } from '../../../src/ui/digicam';
import { LOW_SUN } from '../../../src/kinds/planet/living/shore';
import { FADE_MS } from '../../../src/ui/console';
import { FLY_MAX_UNIT_S, MIN_SPEED_MS } from '../../../src/ui/pace';
import { add, facing, unit, type V3 } from '../../../src/ui/travel';
import { rig } from './rig';

/** Advances Hands in real ms via frame() (120 Hz steps) and applies toggleFly / nearer to Engine/Digicam. */
function advanceHands(r: ReturnType<typeof rig>, toMs: number, out: Said[]) {
  const { m, engine } = r;
  while (r.clock.now < toMs) {
    r.clock.now = Math.min(toMs, r.clock.now + 100);
    m.hands.frame(r.clock.now, s => {
      out.push(s);
      if (s.toggleFly && engine.toggleFly()) { m.sound('detent'); m.touch(); }
      if (s.axes.nearer) engine.approach(s.axes.nearer);
    });
  }
}
type Loose = Event extends infer E ? E extends Event ? Omit<E, 'at'> : never : never;
function drive(r: ReturnType<typeof rig>, events: readonly Loose[], gapMs = 20): Said[] {
  const { m } = r, out: Said[] = [];
  if (r.clock.now === 0) { r.clock.now = 100; m.hands.frame(r.clock.now, () => {}); }
  for (const e of events) {
    m.hands.say({ at: r.clock.now, ...e } as Event);
    advanceHands(r, r.clock.now + 25, out);
    if (gapMs > 0) advanceHands(r, r.clock.now + gapMs, out);
  }
  return out;
}

/** Places the eye over a ball at `radii` radii above its surface, looking at it. */
function placeOver(r: ReturnType<typeof rig>, id: string, radii: number, dir?: V3) {
  const e = r.engine, s = e.sphere(id)!, put = e as unknown as { pose(): { at: V3; rows: unknown }; put(p: unknown): void };
  const p = put.pose(), u = dir ? unit(dir) : unit(add(p.at, s.position, -1));
  put.put({ ...p, at: add(s.position, u, s.radiusM * (1 + radii)) });
  return s;
}

describe('1. flying and walking are one mode with double Space', () => {
  it('starts and stops flying near ground on double Space, falls by gravity and lands on feet walking', () => {
    const r = rig(); r.m.attach(r.engine); const { engine, m } = r;
    engine.loadScene('two-suns'); engine.land(); r.run(20);
    const w = engine.sphere('world')!, h = () => engine.over(w).height;
    expect(engine.mode).toBe('fly'); expect(engine.walking).toBe(true); expect(h()).toBeCloseTo(1.7, 1);

    // Single Space or slow double Space (> doubleMs) does not start flying.
    drive(r, [{ kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' }], 500);
    drive(r, [{ kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' }], 20);
    expect(engine.walking).toBe(true);

    // Quick double Space starts flying in the same mode.
    advanceHands(r, r.clock.now + 600, []);
    const toggle1 = drive(r, [
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
    ], 40);
    expect(toggle1.some(s => s.toggleFly)).toBe(true);
    expect(engine.mode).toBe('fly'); expect(engine.walking).toBe(false);

    // Climb to ~25 m above ground by flying upward.
    engine.approach(Math.log(15 / engine.pace.speedMs()));
    for (let i = 0; i < 600 && h() < 25; i++) { engine.step({ ...STILL, up: 1 }, 1 / 60); }
    const peak = h(); expect(peak).toBeGreaterThan(24);
    engine.halt();

    // Double Space again stops flying: falls by world's own gravity (3.71 m/s^2 on two-suns world).
    advanceHands(r, r.clock.now + 600, []);
    const toggle2 = drive(r, [
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
    ], 40);
    expect(toggle2.some(s => s.toggleFly)).toBe(true);
    expect(engine.mode).toBe('fly'); expect(engine.walking).toBe(true);

    // After 1 s of free fall, drop matches ~0.5 * g * t^2 (g = 3.71 m/s^2 -> ~1.86 m).
    r.run(1, {}, 1 / 60);
    const drop1s = peak - h();
    expect(drop1s).toBeGreaterThan(1.4); expect(drop1s).toBeLessThan(2.3);

    // After 1 s more (total 2 s), accelerates to ~0.5 * 3.71 * 4 = 7.42 m drop.
    r.run(1, {}, 1 / 60);
    const drop2s = peak - h();
    expect(drop2s).toBeGreaterThan(3 * drop1s);

    // Lands cleanly on feet walking at 1.7 m eye height.
    r.run(4, {}, 1 / 60);
    expect(engine.walking).toBe(true); expect(h()).toBeCloseTo(1.7, 1);
    const from = engine.over(w);
    r.run(3, { forward: 1 }, 1 / 60);
    const to = engine.over(w);
    const walkedM = Math.hypot(to.lat - from.lat, (to.lon - from.lon) * Math.cos(from.lat * Math.PI / 180)) * Math.PI / 180 * w.radiusM;
    expect(walkedM).toBeGreaterThan(2); expect(h()).toBeCloseTo(1.7, 1);
    void m;
  });

  it('in deep space does not fall and flying cannot be stopped', () => {
    // 1) In a galaxy (no planets at all).
    const r = rig(); r.m.attach(r.engine); const { engine } = r;
    engine.setMode('fly');
    expect(engine.mode).toBe('fly'); expect(engine.walking).toBe(false);
    const galPos0 = [...r.session.camera.flyPos!];
    drive(r, [
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
    ], 40);
    expect(engine.walking).toBe(false);
    r.run(2, {}, 1 / 30);
    expect(r.session.camera.flyPos).toEqual(galPos0);

    // 2) In a star system far from any planet.
    engine.loadScene('two-suns'); engine.setMode('fly');
    const w = placeOver(r, 'world', 50);
    const h0 = engine.over(w).height;
    advanceHands(r, r.clock.now + 600, []);
    drive(r, [
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
      { kind: 'down', input: 'Space' }, { kind: 'up', input: 'Space' },
    ], 40);
    expect(engine.walking).toBe(false);
    r.run(2, {}, 1 / 30);
    expect(engine.over(w).height).toBeCloseTo(h0, 3);

    // 3) Near a gas giant (no ground).
    let giantFound = false;
    for (let n = 1; n < 60 && !giantFound; n++) {
      engine.loadScene('system:' + n); r.run(1);
      const gas = engine.record?.bodies.find(b => b.make === 'giant' && b.kind === 'planet')?.id;
      if (gas) {
        giantFound = true;
        engine.setMode('fly'); placeOver(r, gas, 0.1);
        expect(engine.toggleFly()).toBe(false);
        expect(engine.walking).toBe(false);
      }
    }
    expect(giantFound).toBe(true);
  });
});

describe('2. wheel speed by ratio, display on change, Shift boost, near-ground easing', () => {
  it('sets walking speed in even ratio steps from 0.2 m/s up, shows speed briefly, and Shift walks faster while held', () => {
    const r = rig(); r.m.attach(r.engine); const { engine, m } = r;
    engine.loadScene('two-suns'); engine.land(); r.run(20);
    const w = engine.sphere('world')!;
    expect(engine.walking).toBe(true);

    // Even steps in ratio via wheel.
    const s0 = engine.pace.speedMs();
    engine.approach(0.2); const s1 = engine.pace.speedMs();
    engine.approach(0.2); const s2 = engine.pace.speedMs();
    expect(s1 / s0).toBeCloseTo(Math.exp(0.2), 6);
    expect(s2 / s1).toBeCloseTo(s1 / s0, 6);

    // Speed shows for a moment when it changes, then clears.
    expect(m.told?.text).toMatch(/m\/s/);
    r.clock.now += 1800 + FADE_MS; m.tick();
    expect(m.told).toBeNull();

    // Down to slow stroll (0.2 m/s) and clamps there.
    engine.approach(-20);
    expect(engine.pace.speedMs()).toBeCloseTo(MIN_SPEED_MS, 6);
    expect(m.told?.text).toBe('0.2 m/s');

    // Walking at 0.2 m/s moves ~0.2 m/s; holding Shift walks faster and returns when released.
    const measureWalk = (fast: boolean) => {
      const a = engine.over(w);
      for (let i = 0; i < 180; i++) engine.step({ ...STILL, forward: 1, fast }, 1 / 60);
      const b = engine.over(w);
      return Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(a.lat * Math.PI / 180)) * Math.PI / 180 * w.radiusM / 3;
    };
    const stroll = measureWalk(false);
    expect(stroll).toBeGreaterThan(0.15); expect(stroll).toBeLessThan(0.26);
    const withShift = measureWalk(true);
    expect(withShift).toBeGreaterThan(2.2 * stroll);
    const afterShift = measureWalk(false);
    expect(afterShift).toBeLessThan(0.3);
  });

  it('sets flying speed in even ratio steps from 0.2 m/s up to max, eases near ground, and Shift flies faster while held', () => {
    const r = rig(); r.m.attach(r.engine); const { engine, m, session } = r;
    // Galaxy range: up to 50 scene units/s (what the page has now).
    engine.setMode('fly');
    engine.approach(100);
    expect(session.camera.flySpeed).toBe(FLY_MAX_UNIT_S);
    expect(m.told?.text).toMatch(/c$/);

    // Down to 0.2 m/s in a star system, even ratio steps.
    engine.loadScene('two-suns'); engine.setMode('fly');
    const w = placeOver(r, 'world', 0.01); // ~34 km above ground
    engine.approach(-100);
    expect(engine.pace.speedMs()).toBeCloseTo(MIN_SPEED_MS, 5);
    expect(m.told?.text).toBe('0.2 m/s');
    const f0 = engine.pace.speedMs();
    engine.approach(0.25); const f1 = engine.pace.speedMs();
    engine.approach(0.25); const f2 = engine.pace.speedMs();
    expect(f1 / f0).toBeCloseTo(Math.exp(0.25), 5);
    expect(f2 / f1).toBeCloseTo(f1 / f0, 5);

    // Near ground easing in flight: set speed to 500 m/s, compare speed at h = 10 m vs h = 2000 m.
    const setLocal = (ms: number) => engine.approach(Math.log(ms / engine.pace.speedMs()));
    const measureFlySpeed = (fast: boolean) => {
      session.camera.flyVel = [0, 0, 0];
      for (let i = 0; i < 20; i++) engine.step({ ...STILL, right: 1, fast }, 1 / 60);
      return engine.speed();
    };
    const putHeight = (heightM: number) => {
      const solid = (engine as unknown as { solid(id: string): { ground: unknown; height?(u: V3): number } }).solid('world');
      const groundH = solid.height?.([1, 0, 0]) ?? 0;
      const put = engine as unknown as { put(p: unknown): void };
      put.put({ at: add(w.position, [1, 0, 0], w.radiusM + groundH + heightM), rows: facing([0, 1, 0], [1, 0, 0]) });
    };
    setLocal(500);
    putHeight(2000);
    const highSpeed = measureFlySpeed(false);
    expect(highSpeed).toBeGreaterThan(400); expect(highSpeed).toBeLessThan(550);

    putHeight(10);
    const lowSpeed = measureFlySpeed(false);
    expect(lowSpeed).toBeLessThan(30); // eased near ground (~15 m/s)
    expect(lowSpeed).toBeGreaterThan(5);

    // Shift flies faster while held even near ground, and eases back when released.
    putHeight(10);
    const lowShift = measureFlySpeed(true);
    expect(lowShift).toBeGreaterThan(2.5 * lowSpeed);
    putHeight(10);
    const lowAfter = measureFlySpeed(false);
    expect(lowAfter).toBeLessThan(lowShift / 2);
  });
});

describe('3. "To the ground" is only offered near a body with ground and goes to the ground under one', () => {
  it('does not offer Land or throw one onto ground when in a galaxy or far from any planet', async () => {
    // 1) Galaxy: no star system, no planets.
    const r = rig(); r.m.attach(r.engine); const { engine, m } = r;
    m.wake(); m.mode = 'orbit';
    expect(engine.landable).toBe(false);
    expect(m.duty().up[0]).not.toBe('Land');
    engine.land(); await engine.landWell(); engine.walk();
    expect(engine.system).toBeNull(); expect(engine.trip).toBeNull(); expect(engine.comeDown()).toBe(false);

    // 2) Star system, far from any planet (50 radii away).
    engine.loadScene('two-suns'); r.run(1);
    const w = placeOver(r, 'world', 50);
    const before = engine.over(w).height;
    m.wake(); m.mode = 'orbit';
    expect(engine.landable).toBe(false);
    expect(m.duty().up).toEqual(['', null]);
    engine.land(); await engine.landWell();
    expect(engine.trip).toBeNull();
    expect(engine.over(w).height).toBeCloseTo(before, 1);

    // 3) Near a star (no ground).
    placeOver(r, 'sun a', 2);
    expect(engine.landable).toBe(false);
    expect(m.duty().up).toEqual(['', null]);
    engine.land(); expect(engine.trip).toBeNull();
  });

  it('is offered near a body with ground and, with no place aimed at, goes to the good light nearest to what one is over', () => {
    const r = rig(); r.m.attach(r.engine); const { engine, m } = r;
    engine.loadScene('two-suns'); r.run(1);
    // Position on the far/other side of the world at 2.5 radii over surface (not the old arbitrary sunlit spot).
    const w = placeOver(r, 'world', 2.5, [-0.6, 0.7, 0.38]);
    const overBefore = engine.over(w);
    m.wake(); m.mode = 'orbit';
    expect(engine.landable).toBe(true);
    expect(m.duty().up[0]).toBe('Land');

    engine.land();
    expect(engine.trip).not.toBeNull();
    r.run(25);
    expect(engine.trip).toBeNull(); expect(engine.walking).toBe(true);
    const overAfter = engine.over(w);
    expect(overAfter.height).toBeCloseTo(1.7, 1);
    const light = (b: { temperatureK: number; radiusM: number; position: readonly number[] }) => b.temperatureK ** 4 * b.radiusM ** 2 / Math.hypot(...b.position.map((x, i) => x - w.position[i]!)) ** 2;
    const sun = engine.system!.spheres.filter(b => b.albedo === undefined).reduce((a, b) => light(b) > light(a) ? b : a).position.map((x, i) => x - w.position[i]!), up = engine.up(), high = Math.asin(sun.reduce((n, x, i) => n + x * up[i]!, 0) / Math.hypot(...sun)) * 180 / Math.PI;
    expect(high).toBeGreaterThan(LOW_SUN[0] - 1); expect(high).toBeLessThan(LOW_SUN[1] + 1);
    const way = (o: { lat: number; lon: number }) => { const a = o.lat * Math.PI / 180, b = o.lon * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; }, from = way(overBefore), to = way(overAfter);
    expect(Math.acos(Math.min(1, from.reduce((n, x, i) => n + x * to[i]!, 0))) * 180 / Math.PI).toBeLessThan(90);
  });
});

describe('4. separate walk mode/button removed; touch and gamepad get the same', () => {
  it('removes separate walk mode and action from wheel, actions, and drawn zones', () => {
    expect(MODES.map(x => x[0])).not.toContain('walk');
    expect(ACTIONS.map(a => a.id)).not.toContain('walk');
    const r = rig(); r.m.attach(r.engine); r.m.wake(); r.m.ring = true;
    const zones = r.draw().zones;
    expect(zones.some(z => z.id === 'mode-walk')).toBe(false);
    expect(zones.some(z => z.id === 'mode-fly')).toBe(true);
  });

  it('gives gamepad double press of jump button and shoulder buttons for speed', () => {
    const r = rig(); r.m.attach(r.engine); const { engine, m } = r;
    engine.loadScene('two-suns'); engine.land(); r.run(20);
    expect(engine.walking).toBe(true);
    m.hands.use('pad');

    // Double press of gamepad jump button (pad:3) starts flying.
    const t1 = drive(r, [
      { kind: 'down', input: 'pad:3' }, { kind: 'up', input: 'pad:3' },
      { kind: 'down', input: 'pad:3' }, { kind: 'up', input: 'pad:3' },
    ], 40);
    expect(t1.some(s => s.toggleFly)).toBe(true);
    expect(engine.walking).toBe(false);

    // Shoulder buttons change speed: R1 (pad:5) faster, L2 (pad:6) slower, and speed shows.
    const s0 = engine.pace.speedMs();
    drive(r, [{ kind: 'down', input: 'pad:5' }, { kind: 'up', input: 'pad:5' }], 40);
    const sUp = engine.pace.speedMs();
    expect(sUp).toBeGreaterThan(s0);
    expect(m.told?.text).toMatch(/m\/s|km\/s|c$/);

    drive(r, [{ kind: 'push', input: 'pad:6', x: 1 }, { kind: 'push', input: 'pad:6', x: 0 }], 40);
    expect(engine.pace.speedMs()).toBeLessThan(sUp);

    // Double press of pad:3 again stops flying near ground.
    advanceHands(r, r.clock.now + 600, []);
    const t2 = drive(r, [
      { kind: 'down', input: 'pad:3' }, { kind: 'up', input: 'pad:3' },
      { kind: 'down', input: 'pad:3' }, { kind: 'up', input: 'pad:3' },
    ], 40);
    expect(t2.some(s => s.toggleFly)).toBe(true);
    expect(engine.walking).toBe(true);
  });

  it('gives touch a jump place (double press toggles fly) and a speed slider', () => {
    const r = rig(390, 640); r.m.attach(r.engine); const { engine, m } = r;
    engine.loadScene('two-suns'); engine.land(); r.run(20);
    m.hands.use('touch');
    const laid = r.draw();
    const jump = laid.zones.find(z => z.id === 'touch-jump')!;
    const slider = laid.zones.find(z => z.id === 'touch-speed')!;
    expect(jump).toBeDefined(); expect(slider).toBeDefined();
    expect(laid.zones.some(z => z.id === 'mode-walk')).toBe(false);

    // Touch speed slider sets walking speed across [0.2 m/s, max] and shows speed.
    slider.slide!(0.5, 1, false); // bottom = slowest (0.2 m/s)
    expect(engine.pace.speedMs()).toBeCloseTo(MIN_SPEED_MS, 5);
    expect(m.told?.text).toBe('0.2 m/s');
    slider.slide!(0.5, 0, true); // top = fastest walking speed
    expect(engine.pace.speedMs()).toBeGreaterThan(5);

    // Double press of the touch jump place starts flying, and double press again stops it.
    let t = r.clock.now + 600;
    const pumpJump = () => {
      jump.hold!(true, t);
      for (let i = 0; i < 3; i++) { const s = m.hands.one(t += STEP_MS); if (s.toggleFly) engine.toggleFly(); }
      jump.hold!(false, t);
      for (let i = 0; i < 3; i++) { const s = m.hands.one(t += STEP_MS); if (s.toggleFly) engine.toggleFly(); }
      t += 30;
    };
    pumpJump(); expect(engine.walking).toBe(true);
    pumpJump(); expect(engine.walking).toBe(false);

    t += 600;
    pumpJump(); expect(engine.walking).toBe(false);
    pumpJump(); expect(engine.walking).toBe(true);
  });
});
