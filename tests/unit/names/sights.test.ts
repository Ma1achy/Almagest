// The nebulae of a galaxy with their names (src/names/sights.ts): the ones the picture holds, plain words that are true of each, the same every time.
import { expect, it } from 'vitest';
import { findScenario } from '../../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../../src/makers/galaxy/procedural';
import { MOST, sights } from '../../../src/names/sights';
import { NEBULA } from '../../../src/names/words';
import { galaxyScale } from '../../../src/makers/galaxy/scene/units';
import { rig } from '../interface/rig';

const scene = findScenario('spiral')!, ctx = generateProceduralSplats(scene.params).structureCtx, all = sights(ctx, 1000 * galaxyScale(scene.params));
it('are those of the galaxy, the brightest of each kind, no two of one name', () => {
  const of = (k: string) => all.filter(s => s.kind === k); for (const k of ['glowing nebula', 'supernova remnant', 'planetary nebula']) { expect(of(k).length, k).toBeGreaterThan(5); expect(of(k).length).toBeLessThanOrEqual(MOST); }
  expect(new Set(all.map(s => s.name)).size).toBe(all.length); expect(new Set(all.map(s => s.id)).size).toBe(all.length); expect(all.every(s => / Nebula$/.test(s.name) && s.at.every(Number.isFinite) && s.radiusPc > 0)).toBe(true);
  const anchors = new Set(ctx.anchors.map(a => [a.x, a.y, a.z].join())); expect(of('glowing nebula').every(s => anchors.has(s.at.join()))).toBe(true); expect(of('planetary nebula').every(s => s.radiusPc < 2)).toBe(true);
  // A word that tells the size or the shape is true.
  for (const s of all) { if (/^(Great|Broad) /.test(s.name)) expect(s.radiusPc).toBeGreaterThan(25); if (/^(Little|Lesser) /.test(s.name)) expect(s.radiusPc).toBeLessThan(0.4); if (NEBULA.hourglass!.some(w => s.name.includes(w))) expect(s.kind).toBe('planetary nebula'); }
  expect(sights(ctx, 1000 * galaxyScale(scene.params))).toEqual(all);
});
it('are in Find, nearest first, and one flies to them', () => {
  const r = rig(720, 450); Object.assign(r.session.renderer, { structure: ctx }); r.m.attach(r.engine); r.run(1); r.m.settings.first = false; r.m.wake(); r.m.open('find'); r.m.tab(0, r.m.tabs().indexOf('Nebulae'));
  const l = r.engine.nebulae(), rows = r.m.rows(); expect(l.map(s => s.distance)).toEqual([...l.map(s => s.distance)].sort((a, b) => a - b)); expect(rows.map(x => x.name)).toEqual(l.slice(0, 40).map(s => s.name)); r.draw();
  const far = l[30]!, was = far.distance; rows[30]!.run!(); expect(r.m.page).toBeNull(); expect(r.engine.mapped).toBe(true); r.press('map-go'); r.press('journey-now'); r.run(6); const now = r.engine.nebulae().find(s => s.id === far.id)!; expect(now.distance).toBeLessThan(was / 10); expect(now.distance / 3.0856775814913673e16 / far.radiusPc).toBeCloseTo(4, 0);
  r.m.open('find'); r.m.typed(far.name.toLowerCase()); expect(r.m.rows().find(x => !x.head)!.name).toBe(far.name);
});
