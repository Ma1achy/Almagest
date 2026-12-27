// The clouds measured round the Sun hold the gas the smooth layer leaves out there.
import { expect, it } from 'vitest';
import { findScenario } from '../../../../engine/views/measured';
import { MILKY_WAY } from '../../../../../../src/makers/galaxy/catalogue/milky-way';
import { buildGasMaps } from '../../../../../../src/makers/galaxy/physics/dust/gas/maps';
import { mapColumn, dustSmooth, dustPhases, cloudDensity } from '../../../../../../src/makers/galaxy/physics/dust/density';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';

it('stand for the local layer: same mean column out to the seam, broken up in the plane', () => {
  const p = findScenario('milky_way')!.params as Parameters<typeof buildGalaxyStructureContext>[0];
  const ctx = buildGalaxyStructureContext(p), k = ctx.gas!.kpcPerUnit, m = buildGasMaps(ctx.gas!, ctx, 512, 512);
  // Face-on column by distance from the Sun: no step where the generated gas takes over.
  const ring = (d: number) => { let s = 0; const n = 72; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; s += mapColumn(m, (MILKY_WAY.r0Kpc + d * Math.cos(a)) / k, d * Math.sin(a) / k) / n; } return s; };
  const columns = [.05, .1, .15, .2, .25, .3, .35, .4, .45, .5, .55].map(ring);
  console.log('face-on column by distance', columns.map(x => x.toFixed(3)).join(' '));
  // Depth to 420 pc round the plane: the measured lane is a string of clouds and windows (map: mean .43, spread of ln 1.04).
  const depth = Array.from({ length: 72 }, (_, i) => {
    const l = 2 * Math.PI * i / 72; let t = 0;
    for (let d = 75; d < 420; d += 6) {
      const at = [(MILKY_WAY.r0Kpc - d / 1000 * Math.cos(l)) / k, d / 1000 * Math.sin(l) / k, MILKY_WAY.zSunKpc / k] as const;
      t += (dustSmooth(m, at) + dustPhases(m, at).clumped + cloudDensity(m, at, 0)) * .006 / k;
    }
    return t;
  });
  const mean = depth.reduce((a, b) => a + b) / 72, ln = depth.map(Math.log), mid = ln.reduce((a, b) => a + b) / 72;
  const spread = Math.sqrt(ln.reduce((a, b) => a + (b - mid) ** 2, 0) / 72);
  console.log('depth in the plane', mean.toFixed(3), 'spread of ln', spread.toFixed(2));
  expect(Math.abs(mean / .43 - 1)).toBeLessThan(.15);
  expect(spread).toBeGreaterThan(.6);
  const inside = columns.slice(0, 5).reduce((a, b) => a + b) / 5, outside = columns.slice(8).reduce((a, b) => a + b) / 3;
  expect(inside / outside).toBeGreaterThan(.7);
  expect(inside / outside).toBeLessThan(1.5);
}, 60000);
