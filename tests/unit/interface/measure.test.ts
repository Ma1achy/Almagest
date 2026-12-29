import { expect, it } from 'vitest';
import { rig } from './rig';

const begun = () => { const r = rig(720, 450); r.m.attach(r.engine); r.m.wake(); r.m.act('measure'); return r; };
it('measures a distance between two points and begins again with the third', () => {
  const { m } = begun(); expect(m.measure!.kind).toBe(1);
  m.point([600, 450]); m.point([800, 450]); expect(m.measure!.points).toHaveLength(2); m.point([700, 400]); expect(m.measure!.points).toHaveLength(1);
});
it('takes three points for an angle, and Undo takes the last away', () => {
  const { m, press, draw } = begun(); press('measure-Angle'); expect(m.measure).toMatchObject({ kind: 2, points: [] });
  for (const p of [[600, 350], [720, 450], [850, 420]] as [number, number][]) m.point(p);
  expect(m.measure!.points).toHaveLength(3); draw(); m.erase(); expect(m.measure!.points).toHaveLength(2);
});
it('walks its tabs with the tab keys and closes with Back', () => {
  const { m } = begun(); m.act('tabNext'); expect(m.measure!.kind).toBe(2); m.act('tabNext'); expect(m.measure!.kind).toBe(0); m.act('tabBack'); expect(m.measure!.kind).toBe(2);
  m.act('back'); expect(m.measure).toBeNull();
});
