import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/galaxy/presets/index';
import { generateGalaxySplats } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { buildGalaxyScene } from '../../../../../../src/makers/galaxy/scene/galaxy-spec';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatFlags, Word } from '../../../../../../src/makers/galaxy/types';

// A merger's galaxies were .35 % fainter than the same galaxies alone. Nothing is lost: alone, a galaxy with gas has regions with
// maps, whose lines shine beside their stars' whole light; in a scene its regions are packets, whose lines are a part of theirs.
it('gives a galaxy its budget of light in a scene, and the lines of its mapped regions on top of it alone', () => {
  const scene = buildGalaxyScene({ ...findScenario('Merger: long tails')!.params, nStellar: 2400, nDustEmit: 480 });
  const p = scene.galaxies[0]!.spec.params;
  const light = (dustBudget?: number) => {
    const g = generateGalaxySplats(p, undefined, { exactBudgetMode: false, starburstGain: 1, dustBudget }), words = new Uint32Array(g.splats.buffer, g.splats.byteOffset, g.splats.length);
    let all = g.resolvedStarLum1e6LsunR + g.mappedLineLum1e6LsunR + g.mappedStarLum1e6LsunR;
    for (let i = 0; i < g.count; i++) if (!((words[i * STRIDE + Word.meta]! >>> 14) & SplatFlags.IS_DUST_EMISSION)) {
      const x = g.splats[i * STRIDE + Word.log_amp]!;
      all += x > 20 ? x : Math.log1p(Math.exp(x));
    }
    return { all, lines: g.mappedLineLum1e6LsunR };
  };
  const L = p.intrinsicLum1e6LsunR, placed = light(p.nDustEmit), alone = light();
  expect(Math.abs(placed.all / L - 1)).toBeLessThan(2e-5);
  expect(alone.lines).toBeGreaterThan(0);
  expect(alone.all).toBeGreaterThan(L);
  expect(alone.all - L).toBeLessThan(alone.lines);
  expect(alone.all / L - 1).toBeLessThan(.005);
}, 60000);
