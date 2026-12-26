import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const shot = (r: ReturnType<typeof rig>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/gestures-${name}.png`, png(r.dots)); } };
const begun = () => { const r = rig(); r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); r.m.hands.use('touch'); r.m.open('settings'); r.m.page!.sub = 2; r.m.touch(); let at = 1000; const row = (id: string) => { r.m.touch(); return r.m.rows().find(x => x.id === 'bind-' + id)!; }, tap = (input: string) => { r.m.hands.say({ at: ++at, kind: 'tap', input }); r.m.hands.one(at += 9); return r.m.hands; }; return { r, row, tap }; };
it('takes a gesture for anything that is pressed, and says who goes without', () => {
  const { r, row, tap } = begun(); expect(r.m.subs()[2]).toBe('Touch'); expect(row('shutter').text).toBe('Three-finger tap'); expect(row('find').caps).toEqual(['None']); expect(row('pick').run).toBeUndefined(); expect(row('up')).toBeUndefined();
  row('find').run!(); expect(row('find').text).toBe('Make a gesture'); shot(r, 'waits'); tap('touch:tap3'); expect(r.m.listen).toBeNull(); expect(row('find').text).toBe('Three-finger tap'); expect(row('shutter').caps).toEqual(['None']); expect(row('shutter').none).toBe(true); shot(r, 'given');
  row('find').run!(); tap('touch:tap'); expect(row('find').text).toBe('Three-finger tap'); expect(r.m.told?.colour).toBe('amber');
  r.m.closePage(); const acted: string[] = [], was = r.m.act.bind(r.m); r.m.act = (id, again) => { acted.push(id); was(id, again); }; r.m.hands.say({ at: 5000, kind: 'tap', input: 'touch:tap3' }); for (const id of r.m.hands.one(5009).struck) r.m.act(id); expect(acted).toEqual(['find']);
});
it('gives the first ones back', () => { const { r, row, tap } = begun(); row('find').run!(); tap('touch:tap2'); r.m.touch(); r.m.rows().find(x => x.id === 'reset')!.run!(); expect(row('keys').text).toBe('Two-finger tap'); expect(row('find').caps).toEqual(['None']); });
