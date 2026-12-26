import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

type Rig = ReturnType<typeof rig>;
const shot = (r: Rig, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/before-${name}.png`, png(r.dots)); } };
const begun = (id = 'spiral') => { const r = rig(720, 450, id); r.m.attach(r.engine); r.m.settings.first = false; r.m.wake(); return r; };
it('shows a galaxy as it was while it is asked for, and loses nothing by it', () => {
  const r = begun(), p = r.session.params, e = r.engine; r.m.before(true); expect(e.before).toBe(false); expect(r.m.told?.text).toBe('No changes'); r.m.told = null;
  const bar = p.bar, gas = p.gasFraction; r.m.edits.write(e.control('bar')!, .7, false); r.m.edits.write(e.control('gasFraction')!, .4, false); const steps = r.history.steps, all = JSON.stringify(p), hash = r.history.hash();
  r.m.before(true); expect(e.before).toBe(true); expect(p.bar).toBe(bar); expect(p.gasFraction ?? .4).not.toBe(gas === undefined ? null : .4); expect(r.m.state()).toEqual(['Before', '']); shot(r, 'held'); r.m.before(false); expect(JSON.stringify(p)).toBe(all); expect(r.history.steps).toBe(steps); expect(r.history.hash()).toBe(hash);
  r.m.before(true); r.m.edits.write(e.control('arms')!, 4, false); expect(e.before).toBe(false); expect([p.bar, p.arms]).toEqual([.7, 4]); r.m.act('before'); expect(p.bar).toBe(bar); r.m.act('marks'); expect(p.bar).toBe(.7);
  r.m.told = null; r.m.open('edit'); expect(r.draw().zones.some(z => z.id === 'line-before')).toBe(true); shot(r, 'edit');
});
it('shows a star system as it was, too', () => {
  const r = begun('spiral'), e = r.engine; e.loadScene('system:3'); const id = e.targets().find(t => !t.sun)!.id, v = e.valuesOf(id).find(x => x.path.endsWith('.tilt'))!; e.setValue(v, 77); const edits = JSON.stringify(e.edits); r.m.before(true); expect(e.edits).toEqual({}); r.m.before(false); expect(JSON.stringify(e.edits)).toBe(edits);
  r.m.before(true); e.setValue(v, 12); expect(Number(e.edits[v.path]) * 180 / Math.PI).toBeCloseTo(12, 6); expect(e.before).toBe(false);
});
it('draws the way one came on the map', () => {
  const r = begun(), e = r.engine; e.setMode('fly'); delete r.session.camera.place; r.session.camera.flyPos = [3, -2, .6]; e.came.length = 0; r.run(3, { forward: 1 }); r.run(3, { forward: .3, right: 1 }); expect(e.came.length).toBeGreaterThan(5); expect(e.came.length).toBeLessThan(600); const n = e.came.length; r.run(2); expect(e.came.length - n).toBeLessThan(6);
  r.m.act('map'); for (let i = 0; i < 30 && e.trip; i++) r.run(1); expect(e.trip).toBeNull(); const m = e.came.length; r.run(1); expect(e.came.length).toBe(m); shot(r, 'way'); const all = r.dots.data.slice(); e.came.length = 0; r.draw(); expect(r.dots.data).not.toEqual(all);
});
