/** The landmarks of a world are on its own ground: a peak is high, a sea is wet, a crater has a floor. */
import { expect, it } from 'vitest';
import { finestLevel } from '../../src/photometric/body/land/cube';
import { landmarks, type Landmark } from '../../src/photometric/body/land/landmarks';
import { groundHeight, world } from '../../src/photometric/body/land/relief';
import { landmarkNames } from '../../src/names/landmarks';
import { rig } from './interface/rig';

const towards = (lat: number, lon: number) => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)] as [number, number, number]; };
function of(scene: string) {
  const r = rig(720, 450, 'spiral'); r.m.attach(r.engine); r.engine.loadScene(scene); r.run(5); const s = r.engine.system!.spheres.find(x => x.land)!, all = landmarks(s.land!, s.radiusM), g = groundHeight(world(s.land!, s.radiusM), Math.min(4, finestLevel(s.radiusM)));
  return { s, all, kind: (k: Landmark['kind']) => all.filter(m => m.kind === k), high: (m: Landmark) => g(towards(m.lat, m.lon)) / 1e3 };
}
it('of a world with seas: water in the seas, land on islands, summits where it says', () => {
  const w = of('wet-world'); expect(w.kind('sea').length).toBeGreaterThan(1); for (const m of w.kind('sea')) expect(w.high(m), JSON.stringify(m)).toBeLessThan(0); for (const m of w.kind('island')) expect(m.size).toBeLessThanOrEqual(1000); expect(w.kind('land').length).toBeGreaterThan(0); for (const m of w.kind('land')) { expect(m.size).toBeGreaterThan(1000); expect(w.high(m)).toBeGreaterThan(-.05); } for (const m of w.kind('island')) expect(w.high(m), JSON.stringify(m)).toBeGreaterThan(-.05);
  expect(w.kind('peak').length).toBeGreaterThan(2); for (const m of w.kind('peak')) expect(Math.abs(w.high(m) - m.size), JSON.stringify(m)).toBeLessThan(.06);
  expect(w.kind('river').length).toBeGreaterThan(0); for (const m of w.kind('river')) expect(Math.abs(w.high(m))).toBeLessThan(.2); expect(w.kind('crater')).toEqual([]);
}, 60000);
it('of a dry one: great craters all over it, peaks, and no water', () => {
  const w = of('dry-world'); expect(w.kind('crater').length).toBeGreaterThan(3); expect(w.all.filter(m => ['sea', 'lake', 'river', 'island'].includes(m.kind))).toEqual([]); expect(Math.max(...w.kind('crater').map(m => Math.abs(m.lat)))).toBeLessThan(89.9);
  for (const m of w.kind('peak')) expect(Math.abs(w.high(m) - m.size), JSON.stringify(m)).toBeLessThan(.06); expect(landmarks(w.s.land!, w.s.radiusM)).toEqual(w.all);
}, 60000);
it('gives them names from one theme, the same for all who look, none twice', () => {
  const marks = Array.from({ length: 40 }, (_, i): Landmark => ({ kind: (['peak', 'sea', 'island', 'crater', 'lake', 'river'] as const)[i % 6]!, lat: 0, lon: i, size: 1 })), a = landmarkNames(1, 1719, 'A3', marks);
  expect(landmarkNames(1, 1719, 'A3', marks)).toEqual(a); expect(landmarkNames(1, 1719, 'A4', marks)).not.toEqual(a); expect(landmarkNames(2, 1719, 'A3', marks)).not.toEqual(a); expect(new Set(a.slice(0, 24)).size).toBe(24);
  expect(a[0]).toMatch(/^Mount /); expect(a[1]).toMatch(/^Sea of | Sea$/); expect(a[3]).toMatch(/ Crater$/); expect(landmarkNames(1, 1719, 'A3', marks.map(m => m.kind === 'island' ? { ...m, kind: 'land' as const } : m))).toEqual(a.map(n => n.replace(/ Island$/, ' Land'))); for (const n of a) expect(n).not.toMatch(/undefined|NaN/);
});
