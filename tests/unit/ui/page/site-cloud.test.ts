import { expect, it } from 'vitest';
import { hasCloud } from '../../../../src/makers/land/terrain-processes/cloud';
import { AIR_FLOATS, WATER_AT, airOver, airSteps } from '../../../../src/makers/land/planet-sites/air';
import { LAND_VIEWS, landScene } from '../../../../src/kinds/land/planet/land/views';
import { siteOf } from '../../../../src/makers/land/planet-sites/site-place';

it('is told without making anything', () => { expect(['fire-geyser-ground', 'fire-eruption-air', 'fire-stripes-air', 'water-falls'].map(hasCloud)).toEqual([true, true, true, true]); expect(['fire-cinder-air', 'fire-smoker-ground', 'water-coast', 'arch'].map(hasCloud)).toEqual([false, false, false, false]); });
it('leaves every other world without air as it was, with none', () => {
  let bare = 0, traced: string[] = [];
  for (const v of LAND_VIEWS) { const s = landScene(v).spheres[1]!, m = siteOf(v.made), old = m && !m.air; if (old && hasCloud(m.site)) { traced.push(v.id); const a = s.air!; expect(a.pressurePa / (s.gravity! * a.molarKg / 6.022e23) * a.rayleighM2, v.id).toBeLessThan(1e-9); expect(a.dust.depth).toBe(0); } else if (old) { bare++; expect(s.air, v.id).toBeUndefined(); } }
  console.log('air that does not show:', traced.join(' '), '; none:', bare, 'views'); expect(bare).toBeGreaterThan(8);
});
it('has air to be drawn in, without one that shows, where the old world had none', () => {
  for (const v of LAND_VIEWS) { const m = siteOf(v.made); if (!m || !hasCloud(m.site)) continue; const s = landScene(v).spheres[1]!; expect(s.air, v.id).toBeDefined(); }
  const g = 0.113, air = { pressurePa: 1e-7, temperatureK: 15000 * 0.04 * g / 8.314, molarKg: 0.04, rayleighM2: 1e-31, dust: { depth: 0, radiusUm: 1.5, variance: 0.3, index: 1.5, absorbs: [[0.38, 0.0145], [20, 0.1]] as const } }; let done, w = airSteps(air, 2.52e5, g, { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]], z: 0 } as never); do { done = w.next(); } while (!done.done);
  const t = airOver(done.value as never, [0.8, 0.8, 0.8]); expect(t.length).toBe(AIR_FLOATS); expect(t.every(Number.isFinite)).toBe(true); expect(t[1]).toBeGreaterThan(90); expect(WATER_AT).toBeGreaterThan(AIR_FLOATS);
}, 60000);
