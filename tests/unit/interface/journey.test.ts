import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/go-${name}.png`, png(r.dots)); } };
function begun() { const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('system:1719'); r.run(5); r.m.settings.first = false; r.m.wake(); const p = r.engine.record!.bodies.filter(b => b.kind === 'planet'); r.engine.go(p[1]!.id); r.run(30); return { r, from: p[1]!.id, to: p[2]!.id }; }
function chosen() { const x = begun(), { r, to } = x; r.m.map(); r.run(20); r.m.mapPick = { id: to, name: r.engine.targets().find(t => t.id === to)!.name, distance: 1 }; r.m.press('set'); return x; }

it('offers the ways to a world from the map, and Back takes only the choice away', () => {
  const { r } = chosen(), l = r.m.journey!.list!; expect(l.ways.length).toBeGreaterThan(1); expect(l.ways.map(w => w.name)).toContain('Direct'); shot(r, 'choose');
  const was = l.at; r.m.press('down'); expect(l.at).not.toBe(was); expect(r.m.duty().set[0]).toBe('Go'); r.m.esc(); expect(r.m.journey!.list).toBeNull(); expect(r.engine.mapped).toBe(true);
});
it('rides there with the clock of the worlds running, burns on the way, and arrives at the world', () => {
  const { r, to } = chosen(), w = r.m.journey!.list!.ways[0]!; r.m.journey!.list!.at = 0; const before = r.engine.unix(); r.m.press('set'); expect(r.engine.mapped).toBe(false);
  let burnt = 0, last = r.engine.unix(), n = 0; for (let i = 0; i < 4000 && !(n && !r.engine.trip); i++) { r.run(.05); const x = r.engine.riden; if (x) { n++; if (x.burn) burnt++; expect(r.engine.unix()).toBeGreaterThanOrEqual(last - 1); last = r.engine.unix(); if (n === 40) { r.m.wake(); shot(r, 'way'); } } }
  expect(n).toBeGreaterThan(100); expect(burnt).toBeGreaterThan(0); expect((r.engine.unix() - before) / 1000).toBeGreaterThan(w.lasts * .9);
  expect(r.engine.nearest()!.id).toBe(to); expect(r.engine.fromYou(to) / r.engine.sphere(to)!.radiusM).toBeLessThan(300); shot(r, 'arrive');
}, 60000);
it('goes slower and faster, hurries to what comes next, and stops where one is', () => {
  const { r } = chosen(); r.m.press('set'); for (let i = 0; i < 400 && !r.engine.riden; i++) r.run(.05); r.m.wake(); const x = () => r.engine.riden!; expect(r.m.duty().left[0]).toBe('Slower'); r.m.press('right'); expect(x().ride.fast).toBe(2); r.m.press('left'); r.m.press('left'); expect(x().ride.fast).toBe(.5);
  if (r.m.duty().set[1]) { r.m.press('set'); const to = x().ride.until!; expect(to).toBeGreaterThan(x().u); for (let i = 0; i < 600 && r.engine.riden && x().ride.until !== undefined; i++) r.run(.05); expect(x().u).toBeGreaterThan(to - .5); }
  r.m.press('down'); expect(r.engine.trip).toBeNull(); const at = r.engine.unix(); r.run(2); expect(r.engine.unix()).toBe(at);
}, 60000);
it('offers no way and flies straight as before while the switch is off', () => {
  const { r, to } = begun(); r.engine.travels = false; expect(r.engine.waysTo(to)).toEqual([]); expect(r.engine.comeDown()).toBe(false);
  r.m.map(); r.run(20); r.m.mapPick = { id: to, name: to, distance: 1 }; r.m.press('set'); expect(r.m.journey!.list).toBeNull(); expect(r.engine.trip).not.toBeNull(); expect(r.engine.riden).toBeNull();
});
it('is on for every visitor', () => { expect(rig(720, 450).engine.travels).toBe(true); });
it('waits while one looks at the map, shows the way ahead there, and goes on', () => {
  const { r, to } = chosen(), e = r.engine; r.m.press('set'); for (let i = 0; i < 400 && !(e.riden && e.riden.u > 6); i++) r.run(.05); const was = e.riden!.u; expect(e.ahead).toBeNull();
  r.m.map(); r.run(10); expect(e.mapped).toBe(true); const a = e.ahead!; expect(a.line).toHaveLength(161); r.m.wake(); shot(r, 'ahead');
  // It begins where one is and ends at the world as it will be, not as it is.
  const near = (p: readonly number[], q: readonly number[]) => Math.hypot(...p.map((x, i) => x - q[i]!)), whole = near(a.line[0]!, a.line[160]!); expect(near(a.line[0]!, e.you()!) / whole).toBeLessThan(.02); expect(near(a.line[160]!, e.sphere(to)!.position) / whole).toBeGreaterThan(.02);
  r.run(5); r.m.map(); for (let i = 0; i < 400 && !e.riden; i++) r.run(.05); expect(e.mapped).toBe(false); expect(e.riden!.u).toBeGreaterThanOrEqual(was); expect(e.riden!.u).toBeLessThan(was + 2); expect(e.ahead).toBeNull();
  for (let i = 0; i < 4000 && e.trip; i++) r.run(.05); expect(e.nearest()!.id).toBe(to);
  // Going elsewhere from the map gives the ride up.
  const x = chosen(), E = x.r.engine; x.r.m.press('set'); for (let i = 0; i < 400 && !(E.riden && E.riden.u > 6); i++) x.r.run(.05); x.r.m.map(); x.r.run(10); x.r.m.goTo(x.from, 'back'); x.r.run(30); expect(E.riden).toBeNull(); expect(E.nearest()!.id).toBe(x.from); x.r.m.map(); x.r.run(10); expect(E.ahead).toBeNull();
}, 60000);
