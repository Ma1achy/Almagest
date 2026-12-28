import { expect, it } from 'vitest';
import { findScenario } from '../../../../src/makers/cosmos/galaxy/presets/index';
import { generateProceduralSplats } from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { MOST, sights } from '../../../../src/names/place/sights';
import { NEBULA } from '../../../../src/names/words';
import { galaxyScale } from '../../../../src/makers/cosmos/galaxy/scene/units';

const scene = findScenario('spiral')!, ctx = generateProceduralSplats(scene.params).structureCtx, all = sights(ctx, 1000 * galaxyScale(scene.params));
it('are those of the galaxy, the brightest of each kind, no two of one name', () => {
  const of = (k: string) => all.filter(s => s.kind === k); for (const k of ['glowing nebula', 'supernova remnant', 'planetary nebula']) { expect(of(k).length, k).toBeGreaterThan(5); expect(of(k).length).toBeLessThanOrEqual(MOST); }
  expect(new Set(all.map(s => s.name)).size).toBe(all.length); expect(new Set(all.map(s => s.id)).size).toBe(all.length); expect(all.every(s => / Nebula$/.test(s.name) && s.at.every(Number.isFinite) && s.radiusPc > 0)).toBe(true);
  const anchors = new Set(ctx.anchors.map(a => [a.x, a.y, a.z].join())); expect(of('glowing nebula').every(s => anchors.has(s.at.join()))).toBe(true); expect(of('planetary nebula').every(s => s.radiusPc < 2)).toBe(true);
  for (const s of all) { if (/^(Great|Broad) /.test(s.name)) expect(s.radiusPc).toBeGreaterThan(25); if (/^(Little|Lesser) /.test(s.name)) expect(s.radiusPc).toBeLessThan(0.4); if (NEBULA.hourglass!.some(w => s.name.includes(w))) expect(s.kind).toBe('planetary nebula'); }
  expect(sights(ctx, 1000 * galaxyScale(scene.params))).toEqual(all);
});
