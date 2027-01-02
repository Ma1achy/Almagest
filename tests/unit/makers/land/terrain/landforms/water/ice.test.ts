import { expect, it } from 'vitest';
import { cover, region } from '../../../../../../../src/makers/land/terrain/landforms/water/region';
import { Drawer, earthLook, prepare } from '../../../../../../../src/makers/land/terrain/landforms/water/view';
import { glacierCover } from '../../../../../../../src/makers/land/terrain/landforms/water/ice/cover';

it('carries the glacier maker’s open crevasses to the exposed ice row and conserves area', () => {
  const ice = region('strain', 128, 2, 47);
  ice.ice.fill(50);
  cover(ice, 'ice').fill(1);
  ice.vx.fill(1);
  const look = earthLook({});
  const drawer = new Drawer(ice, prepare(ice, look), look);
  const surface = glacierCover(drawer);
  const blue = surface.names.indexOf('blue ice'), old = surface.names.indexOf('old ice');
  let exposed = 0, intact = 0;
  ice.silt.fill(1);
  for (let x = 64; x < 192; x++) {
    drawer.ground(x, 128, .5);
    const shares = surface.sample();
    expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
    if (drawer.crevasseM > 0) {
      expect(shares[blue]).toBe(1);
      exposed++;
    } else {
      expect(shares[old]).toBe(1);
      intact++;
    }
  }
  expect(exposed).toBeGreaterThan(0);
  expect(intact).toBeGreaterThan(0);
  ice.silt.fill(0);
  for (let x = 64; x < 192; x++) {
    drawer.ground(x, 128, .5);
    expect(surface.sample()[blue]).toBe(0);
  }
});
