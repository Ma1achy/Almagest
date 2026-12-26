import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { png, rig } from './rig';

const begun = () => { const r = rig(720, 450); r.m.attach(r.engine); r.m.wake(); r.m.act('measure'); return r; };
it('measures a distance between two points and begins again with the third', () => {
  const { m } = begun(); expect(m.measure!.kind).toBe(0); expect(m.duty().right[0]).toBe('Next'); m.press('right'); expect(m.measure!.kind).toBe(1);
  m.point([600, 450]); m.point([800, 450]); expect(m.measure!.points).toHaveLength(2); m.point([700, 400]); expect(m.measure!.points).toHaveLength(1);
});
it('takes three points for an angle, and Undo takes the last away', () => {
  const { m, press, draw } = begun(); press('measure-Angle'); expect(m.measure).toMatchObject({ kind: 2, points: [] });
  for (const p of [[600, 350], [720, 450], [850, 420]] as [number, number][]) m.point(p);
  expect(m.measure!.points).toHaveLength(3); draw(); m.erase(); expect(m.measure!.points).toHaveLength(2);
});
it('walks its tabs with the tab keys and closes with Back', () => {
  const { m } = begun(); m.measureBy(1); m.act('tabNext'); expect(m.measure!.kind).toBe(2); m.act('tabNext'); expect(m.measure!.kind).toBe(0); m.act('tabBack'); expect(m.measure!.kind).toBe(2);
  m.act('back'); expect(m.measure).toBeNull();
});
const look = (r: ReturnType<typeof rig>, name: string) => { r.m.wake(); r.m.ring = false; r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/rule-${name}.png`, png(r.dots)); } };
it('draws the lengths on the thing: a galaxy with its bar and its speed, and a ball', () => {
  const r = rig(720, 450, 'barred'); r.m.attach(r.engine); r.m.wake(); r.m.act('measure'); r.m.measureBy(0); expect(r.m.measures).toEqual(['Sizes', 'Distance', 'Angle']);
  const all = r.engine.extents(); expect(all.map(x => x.name)).toEqual(['', 'Bar']); expect(all[0]!.metres / 9.46e15).toBeGreaterThan(3e4); expect(all[0]!.metres / 9.46e15).toBeLessThan(2.5e5); expect(r.engine.turning()!.kms).toBeGreaterThan(100); expect(r.engine.turning()!.kms).toBeLessThan(400); look(r, 'galaxy');
  r.engine.loadScene('system:1719'); r.run(5); r.m.measureBy(0); const n = r.engine.nearest()!; expect(r.engine.extents()).toHaveLength(1); expect(r.engine.extents()[0]!.metres).toBeCloseTo(2 * n.radiusM); expect(r.engine.turning()).toBeNull(); look(r, 'ball');
  r.engine.loadScene('antennae_merger'); r.m.measureBy(0); expect(r.engine.extents()).toEqual([]); look(r, 'merger');
});
it('says how long light takes between two worlds, with their names', () => {
  const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('system:1719'); r.run(5); r.m.wake(); r.m.act('map'); r.run(20); r.engine.toStep(1); r.run(20); r.engine.mapped = false; r.m.act('measure');
  const t = r.engine.targets().filter(x => x.at); expect(t.length).toBeGreaterThan(1); r.m.point(t[0]!.at!); r.m.point(t.at(-1)!.at!); expect(r.m.measure!.points).toHaveLength(2); expect(r.engine.ballAt(r.m.measure!.points[0]!)!.name).toBe(t[0]!.name); look(r, 'worlds'); const bar = r.engine.perPixel() * r.session.camera.height; expect(bar).toBeGreaterThan(1e10); expect(bar).toBeLessThan(1e12);
});
it('draws the heights along a line where the ground has them', () => {
  const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('two-suns'); r.run(5); // Over high land.
  let best: [number, number, number] = [0, 0, -Infinity]; for (let lat = -60; lat <= 60; lat += 10) for (let lon = 0; lon < 360; lon += 15) { r.engine.land(lat, lon, 4000); const s = r.engine.nearest()!; void s; const to = r.engine.trip!.way.at(1).at, d = Math.hypot(...to.map((v, i) => v - s.position[i]!)) - s.radiusM - 4000; if (d > best[2]) best = [lat, lon, d]; }
  expect(best[2]).toBeGreaterThan(500); r.engine.land(best[0], best[1], 1500); r.run(40); r.m.wake(); r.m.act('measure'); if (!r.engine.hasHeights) return;
  expect(r.m.measures.at(-1)).toBe('Profile'); r.m.measureBy(3); r.m.point([500, 860]); r.m.point([1000, 640]); expect(r.m.measure!.points).toHaveLength(2);
  const h = r.engine.heights(r.m.measure!.points[0]!, r.m.measure!.points[1]!, 60); expect(h).toHaveLength(60); expect(h.every(Number.isFinite)).toBe(true); expect(r.engine.span(r.m.measure!.points[0]!, r.m.measure!.points[1]!)).toBeGreaterThan(300);
  // The point stands on the ground, not on the ball under it.
  const n = r.engine.nearest()!, p = r.m.measure!.points[0]!, up = Math.hypot(...p.map((v, i) => v - n.position[i]!)) - n.radiusM; expect(Math.abs(up - Math.max(0, h[0]!))).toBeLessThan(5); look(r, 'ground');
});
