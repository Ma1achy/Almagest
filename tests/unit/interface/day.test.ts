// The day of a place as a gauge, what comes next, and the clock's own keys.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { day, eclipses, mainSun, next, sunAt } from '../../../src/observe/day';
import { apart, Sky } from '../../../src/observe/ours';
import { makeSystem } from '../../../src/universe/systems/make';
import { fromUnixMs } from '../../../src/universe/clock';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/day-${name}.png`, png(r.dots)); } };
const NOW = fromUnixMs(Date.UTC(2026, 11, 25));
it('finds midnights, sunrise, sunset and eclipses as the sky has them', () => {
  let days = 0, dark = 0;
  for (let seed = 1700; seed < 1760; seed++) {
    const s = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 }), moon = s.bodies.find(b => b.kind === 'moon' && s.bodies.find(p => p.id === b.about)?.radius! > 2e7); if (!moon) continue;
    const sky = new Sky(s, NOW, { world: moon.id, lat: .1, lon: .3, heightM: 2 }), sun = mainSun(sky)!, d = day(sky, sun); if (!d) continue; days++;
    expect(d.from).toBeLessThanOrEqual(0); expect(d.to).toBeGreaterThan(0); expect(d.sun[0]).toBeLessThan(Math.max(...d.sun)); if (d.rise !== undefined) { expect(Math.abs(sunAt(sky, sun, d.rise))).toBeLessThan(.01); expect(sunAt(sky, sun, d.rise + 60)).toBeGreaterThan(0); }
    const up = next(sky, sun, true); if (up !== null) { expect(up).toBeGreaterThan(0); expect(Math.abs(sunAt(sky, sun, up))).toBeLessThan(.01); }
    let first = null; for (const e of eclipses(sky, sun, 0, 20 * (d.to - d.from))) if (e) { first = e; break; } if (!first) continue; dark++;
    const l = sky.lamps(first.most), S = l.find(x => x.id === sun)!, B = l.find(x => x.id === first.by)!; expect(apart(S, B)).toBeLessThan((S.wide + B.wide) / 2); expect(S.altDeg).toBeGreaterThan(-S.wide);
    for (const t of [first.from, first.to]) { const q = sky.lamps(t), a = q.find(x => x.id === sun)!, b = q.find(x => x.id === first.by)!; expect(Math.abs(apart(a, b) - (a.wide + b.wide) / 2)).toBeLessThan(.02); } expect(first.from).toBeLessThan(first.most); expect(first.to).toBeGreaterThan(first.most);
  }
  expect(days).toBeGreaterThan(3); expect(dark).toBeGreaterThan(0);
});
it('shows the day beside the wheel, goes to what comes next, and turns the clock with the sides', () => {
  let r = rig(720, 450), id = '';
  for (let n = 1; n < 200 && !id; n++) { r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('system:' + n); r.run(1); const s = r.engine.record!; id = s.bodies.find(b => b.kind === 'planet' && b.make === 'sea' && !b.locked && s.bodies.some(m => m.about === b.id))?.id ?? ''; }
  r.m.settings.first = false; r.m.wake(); r.engine.go(id); r.run(30); r.engine.land(20, 30, 1.7); r.run(40); r.m.wake(); r.m.mode = 'time'; r.m.ring = false; r.m.touch(); expect(r.engine.onGround).toBe(true);
  const names = () => ['left', 'right', 'up', 'down', 'set'].map(k => r.m.duty()[k as 'left'][0]); shot(r, 'gauge'); expect(names()).toEqual([r.engine.paces(-1) ? 'Slower' : '', 'Faster', 'Next', 'Date', r.engine.time().playing ? 'Stop' : 'Start']); expect(r.m.state()[0]).toMatch(/ \d\d:\d\d$/);
  const zone = r.draw().zones.find(z => z.id === 'day')!, clock = () => r.m.state()[0].slice(-5); zone.slide!(0, .5, false); expect(clock()).toMatch(/^1[12]:/); zone.slide!(0, 1 - 6 / 24, true); expect(clock()).toMatch(/^0[56]:/);
  r.m.press('up'); expect(r.m.tabs()).toEqual([]); const rows = r.m.rows(); expect(rows.map(x => x.name)).toEqual(expect.arrayContaining(['Sunset'])); shot(r, 'next'); const before = r.engine.unix(), set = rows.find(x => x.name === 'Sunset')!; set.run!(); expect(r.engine.unix()).toBeGreaterThan(before); expect(r.m.page).toBeNull();
  const sky = r.engine.sky(true)!; expect(Math.abs(sunAt(sky, mainSun(sky)!, 0))).toBeLessThan(.05); shot(r, 'sunset');
});
