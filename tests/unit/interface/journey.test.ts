import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/go-${name}.png`, png(r.dots)); } };
function begun() { const r = rig(720, 450); r.m.attach(r.engine); r.engine.travels = true; r.engine.loadScene('system:1719'); r.run(5); r.m.settings.first = false; r.m.wake(); const p = r.engine.record!.bodies.filter(b => b.kind === 'planet'); r.engine.go(p[1]!.id); r.run(30); return { r, from: p[1]!.id, to: p[2]!.id }; }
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
it('comes down from an orbit to stand on the ground, where the way said', () => {
  // The first systems with ground to stand on.
  let r = rig(720, 450), solid: { id: string; name: string }[] = []; let stood = 0;
  for (let n = 1; n < 60 && solid.length < 2; n++) { r = rig(720, 450); r.m.attach(r.engine); r.engine.travels = true; r.engine.loadScene('system:' + n); r.run(5); solid = r.engine.record!.bodies.filter(b => ['rock', 'sea', 'ice', 'soot'].includes(b.make) && b.kind !== 'comet'); }
  expect(solid.length).toBeGreaterThan(1); r.m.settings.first = false; r.m.wake();
  for (const b of solid.slice(0, 4)) {
    r.engine.go(b.id); r.run(30); r.m.mode = 'orbit'; expect(r.engine.comeDown(), b.name).toBe(true); let seen = 0, low = Infinity, site: { lat: number; lon: number } | null = null;
    for (let i = 0; i < 4000 && (r.engine.trip || !seen); i++) { r.run(.05); if (r.engine.riden) { seen++; site = r.engine.riden.ride.way as unknown as { lat: number; lon: number }; low = Math.min(low, r.engine.over(r.engine.sphere(b.id)!).height); if (seen === 700) { r.m.wake(); shot(r, 'down'); } } }
    r.run(1); expect(seen, b.name).toBeGreaterThan(100); expect(low, b.name).toBeGreaterThan(1); expect(r.engine.walking, b.name).toBe(true); const o = r.engine.over(r.engine.sphere(b.id)!), k = 180 / Math.PI, turn = (x: number) => x - 360 * Math.round(x / 360); expect(o.lat, b.name).toBeCloseTo(site!.lat * k, 0); expect(turn(o.lon + site!.lon * k), b.name).toBeCloseTo(0, 0); expect(r.engine.over(r.engine.sphere(b.id)!).height).toBeLessThan(3); stood++; r.engine.halt(); r.engine.walking = false;
  }
  expect(stood).toBeGreaterThan(0);
}, 120000);
it('offers no way and flies straight as before while the switch is off', () => {
  const { r, to } = begun(); r.engine.travels = false; expect(r.engine.waysTo(to)).toEqual([]); expect(r.engine.comeDown()).toBe(false);
  r.m.map(); r.run(20); r.m.mapPick = { id: to, name: to, distance: 1 }; r.m.press('set'); expect(r.m.journey!.list).toBeNull(); expect(r.engine.trip).not.toBeNull(); expect(r.engine.riden).toBeNull();
});
it('is off for a new engine', () => { expect(rig(720, 450).engine.travels).toBe(false); });
