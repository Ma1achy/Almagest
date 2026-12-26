import { expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { calendarOf } from '../../../src/universe/calendar';
import { png, rig } from './rig';

const shot = (draw: () => unknown, m: ReturnType<typeof rig>['m'], name: string) => { void m; draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/date-${name}.png`, png(last!)); } };
let last: ReturnType<typeof rig>['dots'] | undefined;

function begun(ms = Date.UTC(2026, 0, 31, 16, 17, 30)) {
  const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('two-suns'); r.engine.toDate(ms); r.m.wake(); r.m.act('time'); r.m.act('time');
  const row = (id: string) => r.m.rows().find(x => x.id === 'date-' + id)!, now = () => new Date(Math.round(r.engine.unix() / 1000) * 1000).toISOString().slice(0, 19); return { ...r, row, now };
}
it('opens the date with Time once more, and with a click on it', () => {
  const { m, press, draw } = begun(); expect(m.page?.id).toBe('date'); expect(m.rows().map(r => r.name + ' ' + r.text)).toEqual(['Year 2026', 'Month Jan', 'Day 31', 'Hour 16', 'Minute 17']);
  m.act('time'); expect(m.page).toBeNull(); draw(); press('date'); expect(m.page?.id).toBe('date');
});
it('turns each part and carries over, and keeps to days that there are', () => {
  const { row, now } = begun(); row('month').step!(1); expect(now()).toBe('2026-02-28T16:17:30'); row('month').step!(-1); row('day').step!(5); expect(now()).toBe('2026-02-02T16:17:30');
  row('hour').step!(9); expect(now()).toBe('2026-02-03T01:17:30'); row('month').step!(-2); expect(now()).toBe('2025-12-03T01:17:30');
});
it('takes numbers and names of months, and refuses what is none', () => {
  const { row, now } = begun(); expect(row('month').type!('jun')).toBe(true); expect(now()).toBe('2026-06-30T16:17:30'); expect(row('year').type!('44')).toBe(true); expect(now()).toBe('0044-06-30T16:17:30');
  const was = now(); for (const [id, bad] of [['month', '13'], ['month', 'x'], ['day', '0'], ['day', '32'], ['hour', '24'], ['minute', '-1'], ['year', '1e9'], ['year', '']]) expect(row(id!).type!(bad!), id + ' ' + bad).toBe(false); expect(now()).toBe(was);
});
it('leads back to where and when one was', () => {
  const { m, row, now, run, engine } = begun(), was = now(); row('year').step!(100); expect(now()).not.toBe(was); expect(m.tabs()).toEqual(['Universe']); m.closePage(); m.mode = 'time'; m.act('erase'); expect(m.page).toMatchObject({ id: 'date', slot: 'before' }); expect(m.tabs()).toEqual([]); expect(m.rows()[0]).toMatchObject({ name: 'Now', text: '31 Jan 2126 16:17' }); expect(m.rows()[1]!.text).toBe('31 Jan 2026 16:17'); expect(m.rows()).toHaveLength(2);
  m.rows()[1]!.run!(); run(5); expect(now()).toBe(was); expect(engine.system).toBeTruthy(); expect(m.dates!.been).toHaveLength(2);
});
it('takes the last day for a typed one that the month does not have, and carries on when it is stepped past', () => {
  const { row, now } = begun(Date.UTC(2026, 3, 12, 8)); expect(row('day').type!('31')).toBe(true); expect(now()).toBe('2026-04-30T08:00:00'); row('day').step!(1); expect(now()).toBe('2026-05-01T08:00:00');
  const leap = begun(Date.UTC(2028, 1, 3)); leap.row('day').type!('30'); expect(leap.now()).toBe('2028-02-29T00:00:00');
});

function there() { const r = rig(720, 450); last = r.dots; r.m.attach(r.engine); r.engine.loadScene('system:3'); r.run(3); const w = r.engine.record!.bodies.find(b => b.kind === 'planet' && calendarOf(r.engine.record!, b.id)?.parts.some(p => p.id === 'day'))!; r.engine.go(w.id); r.run(60 * 20); r.m.wake(); r.m.act('time'); r.m.act('time'); return { ...r, w }; }
it('has the date of the world one is at, by its own sun, and of a home', () => {
  const { m, engine: e, w, draw } = there(); expect(e.nearest()!.id).toBe(w.id); expect(m.tabs()).toEqual(['Universe', e.called(w.id)]); expect(m.rows()[0]!.name).toBe('Year'); m.page!.tab = 1; m.touch(); const names = m.rows().map(r => r.name); expect(names[0]).toBe('Year'); expect(names.at(-1)).toBe('Make this home'); shot(draw, m, 'world');
  const day = m.rows().findIndex(r => r.name === 'Day'); expect(day).toBeGreaterThan(0); { const was = m.rows()[day]!.text, t = e.session.clock.now; m.rows()[day]!.step!(1); expect(m.rows()[day]!.text).not.toBe(was); expect(e.session.clock.now > t).toBe(true); expect(m.dates!.been.length).toBeGreaterThan(0); m.rows()[day]!.step!(-1); expect(m.rows()[day]!.type!('99999')).toBe(false); }
  m.rows().at(-1)!.run!(); expect(m.tabs()).toEqual(['Universe', 'Home', e.called(w.id)]); expect(m.page!.tab).toBe(1); expect(m.rows()[0]!.text).toBe('1'); expect(m.rows().at(-1)!.name).toBe('Forget home'); shot(draw, m, 'home'); m.page!.tab = 2; m.touch(); expect(m.rows().at(-1)!.name).toBe('This is home');
  // Home goes with the visitor, not with the place.
  const kept = JSON.parse(JSON.stringify(m.settings.home)); e.loadScene('two-suns'); m.act('time'); if (m.page?.id !== 'date') m.act('time'); m.settings.home = kept; m.touch(); expect(m.tabs()[1]).toBe('Home'); m.page!.tab = 1; m.touch(); m.rows().at(-1)!.run!(); expect(m.settings.home).toBeUndefined(); expect(m.tabs()).not.toContain('Home');
}, 120000);
