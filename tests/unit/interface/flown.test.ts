/** The view moves in steps of 1/120 s: the same way as before, smooth on every screen, and it can be flown again. */
import { expect, it } from 'vitest';
import { Hands, STEP_MS, type Event } from '../../../src/ui/controls/hands';
import { Pilot, STILL, same, type Move } from '../../../src/ui/controls/pilot';
import { isFlight, quiet, read, write, type Track } from '../../../src/ui/controls/track';
import { Profile } from '../../../src/ui/controls/profile';
import { pair, type Said } from '../../../src/ui/controls/hands';
import { cameraEye, cameraRotationMatrix } from '../../../src/core/camera';
import { rig } from './rig';

type Rig = ReturnType<typeof rig>;
const DRAG = .0024, begun = (mode: 'fly' | 'orbit', id = 'spiral') => { const r = rig(720, 450, id); r.m.attach(r.engine); r.m.wake(); if (mode === 'fly') r.engine.setMode('fly'); return r; };
const moved = (s: Said, sign = 1): Move => { const [x, y] = pair(s, 'move'), [tx, ty] = pair(s, 'turn'), [px, py] = pair(s, 'pan'); return { ...STILL, forward: 0 - y, right: x, up: s.axes.rise ?? 0, roll: s.axes.roll ?? 0, fast: s.held.includes('fast'), glance: s.held.includes('glance'), turn: [tx / DRAG * sign, ty / DRAG * sign], pan: [0 - px, 0 - py], near: s.axes.nearer ?? 0, ...s.at ? { at: s.at } : {} }; };
/** Lives through these events with frames at these times; `each` sees the drawn camera. `old`: as it was before, one move a frame, by the last level. */
function live(r: Rig, events: readonly Event[], times: readonly number[], old = false, each?: (t: number) => void) {
  const e = r.engine, c = r.session.camera, hands = new Hands(new Profile(), () => e.mode === 'orbit' ? 'orbit' : 'fly'), sign = e.mode === 'orbit' ? -1 : 1; let n = 0, last = 0;
  const pilot = new Pilot({ step: (v, dt, trial) => { if (trial) e.step(v, dt, true); else e.flown(v, dt); }, own: () => e.beside(), fresh() {} }, () => c); hands.frame(0, () => {});
  for (const t of times) {
    while (n < events.length && events[n]!.at <= t) hands.say(events[n++]!);
    if (old) {
      let level: Move = STILL; const turn: [number, number] = [0, 0], pan: [number, number] = [0, 0]; let any = false;
      hands.frame(t, s => { any = true; level = moved(s, sign); turn[0] += level.turn[0]; turn[1] += level.turn[1]; pan[0] += level.pan[0]; pan[1] += level.pan[1]; if (level.near) e.approach(level.near, level.at && [level.at[0], level.at[1]]); });
      if (any) kept = level; e.step({ ...kept, turn, pan, near: 0 }, Math.min((t - last) / 1000, .1)); last = t;
    } else pilot.frame({ frame: (at, f) => { hands.frame(at, s => f(moved(s, sign))); }, ahead: () => { const { said, dt } = hands.ahead(); return { move: moved(said, sign), dt }; } }, t);
    each?.(t); if (!old) pilot.settle();
  }
  return r;
}
let kept: Move = STILL;
const at = (hz: number, ms: number) => Array.from({ length: Math.floor(ms * hz / 1000) }, (_, i) => (i + 1) * 1000 / hz), down = (t: number, input: string): Event => ({ at: t + .123, kind: 'down', input }), up = (t: number, input: string): Event => ({ at: t + .123, kind: 'up', input });
const drags = (from: number, n: number, x: number, y: number, input = 'mouse:move'): Event[] => Array.from({ length: n }, (_, i): Event => ({ at: from + i * 8 + .3, kind: 'drag', input, x, y })), sorted = (e: Event[]) => e.sort((a, b) => a.at - b.at);
/** Ten things people do, 4 s each. */
const TEN: [string, 'fly' | 'orbit', Event[]][] = [
  ['forward', 'fly', [down(100, 'KeyW'), up(2100, 'KeyW')]], ['forward in short presses', 'fly', [0, 1, 2, 3, 4, 5].flatMap(i => [down(100 + 400 * i, 'KeyW'), up(260 + 400 * i, 'KeyW')])],
  ['aside and up', 'fly', [down(100, 'KeyD'), down(400, 'KeyR'), up(1500, 'KeyD'), up(2200, 'KeyR')]], ['faster', 'fly', [down(100, 'KeyW'), down(600, 'Shift'), up(1400, 'Shift'), up(2000, 'KeyW')]],
  ['turned while flying', 'fly', sorted([down(100, 'KeyW'), ...drags(300, 150, 4, 1), up(2300, 'KeyW')])], ['turned standing', 'fly', drags(200, 200, 5, -2)], ['rolled', 'fly', [down(100, 'KeyE'), down(300, 'KeyW'), up(1200, 'KeyE'), up(1800, 'KeyW')]],
  ['speed by the wheel', 'fly', sorted([down(100, 'KeyW'), ...[500, 700, 900].map((t): Event => ({ at: t, kind: 'step', input: 'wheel:up', x: 100 })), up(2200, 'KeyW')])],
  ['round by the mouse', 'orbit', sorted([down(100, 'mouse:0'), ...drags(150, 150, 4, 1, 'mouse:drag0'), up(1500, 'mouse:0')])], ['nearer by the wheel', 'orbit', [200, 320, 440, 900].map((t): Event => ({ at: t, kind: 'step', input: 'wheel:up', x: 100 }))]];
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((x, i) => x - b[i]!)), way = (r: Rig, e: readonly Event[], hz: number, old: boolean) => { const eyes: number[][] = [], rows: number[][] = []; kept = STILL; live(r, e, at(hz, 4000), old, () => { eyes.push([...cameraEye(r.session.camera)]); rows.push([...cameraRotationMatrix(r.session.camera)]); }); return { eyes, rows }; };
/** The old way hung on the screen: a press was rounded to whole frames, a turn taken in bites. At 120 pictures a second its frame was one step, so that is what it is held to; 60 is told beside it. */
it('flies the way it flew before, for ten recorded inputs', () => {
  const told: string[] = []; let most = 0, turned = 0;
  for (const hz of [120, 60]) for (const [name, mode, e] of TEN) {
    const a = way(begun(mode), e, hz, true), b = way(begun(mode), e, hz, false), long = a.eyes.reduce((s, p, i) => s + (i ? dist(p, a.eyes[i - 1]!) : 0), 0);
    const off = Math.max(...a.eyes.map((p, i) => dist(p, b.eyes[i]!))), end = dist(a.eyes.at(-1)!, b.eyes.at(-1)!), angle = Math.max(...a.rows.map((p, i) => Math.acos(Math.min(1, (p.reduce((s, x, k) => s + x * b.rows[i]![k]!, 0) - 1) / 2)))) * 180 / Math.PI;
    told.push(`${hz} Hz, ${name}: way ${long.toFixed(4)}, farthest apart ${(100 * off / Math.max(long, 1e-9)).toFixed(3)} %, at the end ${(100 * end / Math.max(long, 1e-9)).toFixed(3)} %, turned apart ${angle.toFixed(4)}°`); if (hz < 120) continue; if (long > .001) most = Math.max(most, off / long); turned = Math.max(turned, angle);
  }
  console.log(told.join('\n')); expect(most, told.join('; ')).toBeLessThan(.001); expect(turned, told.join('; ')).toBeLessThan(.01);
});
it('stands at the same place after every step at 30, 60, 120, 144 and uneven frames', () => {
  const e = TEN[4]![2], end = (times: number[]) => { const r = begun('fly'); live(r, e, times); return JSON.stringify([r.session.camera.flyPos, r.session.camera.flyQuat]); }, ref = end(at(120, 4000)); let u = 0; const uneven: number[] = []; for (let i = 1; u < 3990; i++) uneven.push(u += 5 + (i * 7919 % 83));
  for (const hz of [30, 60, 144]) expect(end(at(hz, 4000)), `${hz}`).toBe(ref); expect(end([...uneven, 4000])).toBe(ref);
});
it('is drawn evenly on a screen of 60, 120 or 144 pictures a second', () => {
  for (const hz of [60, 120, 144, 165]) { const r = begun('fly'), eyes: number[][] = []; live(r, [down(.1, 'KeyW')], at(hz, 3000), false, () => eyes.push([...cameraEye(r.session.camera)])); const v = eyes.slice(-100).map((p, i, a) => i ? dist(p, a[i - 1]!) : 0).slice(1), rate = v.map((x, i) => i ? x / v[i - 1]! : 1); expect(Math.max(...rate), `${hz}`).toBeLessThan(1.04); expect(Math.min(...rate), `${hz}`).toBeGreaterThan(.96); }
});
it('is never more than a step behind the hand, and a long frame counts for a quarter of a second', () => {
  const r = begun('fly'), was = [...r.session.camera.flyQuat!], one = [16.7, 33.4, 50.1]; let seen = 0; live(r, [{ at: 48, kind: 'drag', input: 'mouse:move', x: 20, y: 0 }], one, false, t => { if (!seen && !same([...r.session.camera.flyQuat!], was)) seen = t; }); expect(seen).toBe(50.1);
  const far = (gap: number) => { const q = begun('fly'); live(q, [down(1, 'KeyW')], [...at(60, 2000), 2000 + gap], false); return [...cameraEye(q.session.camera)]; }, a = far(16.7), b = far(250), c = far(5000); expect(dist(a, b)).toBeGreaterThan(0); expect(dist(a, c)).toBeLessThan(1.02 * dist(a, b));
});
it('looks about without leaving its way, and looks ahead again', () => {
  const r = begun('fly'), c = r.session.camera, dir = () => { const v = c.flyVel!, l = Math.hypot(...v); return v.map(x => x / l); }, go = (n: number, v: Partial<Move>) => { for (let i = 0; i < n; i++) r.engine.step({ ...STILL, ...v }, 1 / 120); };
  go(120, { forward: 1 }); const way = dir(), q = [...c.flyQuat!]; go(60, { forward: 1, glance: true, turn: [6, 1] }); expect(Math.abs(dist(c.flyQuat!, q))).toBeGreaterThan(.1); dir().forEach((x, i) => expect(x).toBeCloseTo(way[i]!, 6));
  go(60, { forward: 1 }); expect(c.flyQuat).toEqual(q); go(5, { glance: true, turn: [9, 0] }); go(2, {}); go(1, { turn: [1, 0] }); const kept = [...c.flyQuat!]; go(80, {}); expect(c.flyQuat).toEqual(kept);
});
it('is flown again from its record, after a trip through a file, with a jump in it', () => {
  const r = begun('fly'), e = r.engine, note = () => JSON.stringify([r.session.camera.flyPos, r.session.camera.flyQuat]);
  live(r, sorted([...TEN[4]![2]]), at(60, 1500), false); r.engine.level(); live(r, sorted([...TEN[2]![2]]), at(120, 2500), false); const end = note(), t = e.lastFlight!; expect(quiet(t)).toBe(false); expect(t.marks.length).toBeGreaterThan(1); const text = write(t); expect(isFlight(text)).toBe(true); expect(text.length).toBeLessThan(120000);
  const back: Track = read(text); expect(back.steps).toBe(t.steps); const other = begun('orbit'); expect(other.engine.flyAgain(back)).toBe(true); const a = other.engine.again!; while (!a.done) { other.engine.step(a.one(), 1 / 120); } // The outermost frame is made anew when a mark is put back, equal but for its last digits.
  const close = (c: Rig['session']['camera']) => { const [p, q] = JSON.parse(end) as number[][]; expect(dist(c.flyPos!, p!) / Math.hypot(...p!)).toBeLessThan(1e-12); expect(dist(c.flyQuat!, q!)).toBeLessThan(1e-12); };
  close(other.session.camera); expect(e.flyAgain(t)).toBe(true); const b = e.again!; while (!b.done) e.step(b.one(), 1 / 120); close(r.session.camera);
  for (const bad of ['{}', text.replace('"version":1', '"version":2'), text.replace(/"steps":\d+/, '"steps":1e99'), text.replace('"rate":0', '"rate":"x"')]) expect(() => read(bad)).toThrow();
});
it('has a line under Views, flies there, and stops for the hand', () => {
  const r = begun('fly'); r.m.settings.first = false; const views = () => { r.m.open('places'); r.m.page!.tab = r.m.tabs().indexOf('Views'); r.m.touch(); return r.m.rows().map(x => x.id); }; expect(views()).not.toContain('flight-again'); r.m.closePage(); live(r, TEN[0]![2], at(60, 3000)); expect(views()).toContain('flight-again');
  r.m.rows().find(x => x.id === 'flight-again')!.run!(); expect(r.m.page).toBeNull(); expect(r.engine.again).toBeTruthy(); expect(r.m.state()[0]).toBe('Flight'); r.draw(); r.m.esc(); expect(r.engine.again).toBeNull(); const text = write(r.engine.lastFlight ?? { version: 1, scene: r.engine.saved() as never, steps: 9, said: [], marks: [{ step: 0, view: {}, own: {}, moment: '0', rate: 0 }] }); expect(r.m.flights!.known(text)).toBe(true); expect(r.m.flights!.known('{"seed":1}')).toBe(false); r.m.flights!.open(text.slice(0, -1)); expect(r.m.told?.text).toBe('This flight cannot be opened'); r.m.flights!.open(text); expect(r.engine.again).toBeTruthy();
});
it('stands still while nothing is asked, and puts back what was only drawn', () => {
  const r = begun('fly'), c = r.session.camera; live(r, TEN[0]![2], at(144, 4000)); const was = JSON.stringify(c); live(r, [], at(144, 500)); expect(JSON.stringify(c)).toBe(was); expect(STEP_MS).toBeCloseTo(8.333, 3);
});
