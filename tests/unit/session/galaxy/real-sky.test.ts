import { expect, it } from 'vitest';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { SUN_POSITION } from '../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { galaxyScale } from '../../../../src/makers/cosmos/galaxy/scene/units';
import { buildGalaxyStructureContext } from '../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { generateBaseStars } from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/catalogue';
import { STELLAR_POINT_FLOATS } from '../../../../src/makers/cosmos/galaxy/types';
import { realNearStars } from '../../../../src/makers/shared/laid/real-sky';
import { MILKY_WAY_RECORD } from '../../../../src/makers/cosmos/galaxy/laws/records';
import { tiered } from '../../../../src/session/galaxy/scene';
import { galaxyIn } from '../../../../src/session/galaxy/frame';
import { HOME } from '../../../../src/universe/address/home';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { NONE, type Common } from '../../../../src/universe/common';
import { TODAY } from '../../../../src/universe/time/now';

const laid: Common = { ...NONE, systems: { 'laid-records.realSky': 1 } };
const homeIn = (how: Common) => {
  const found = galaxyIn(openCatalogue({ seed: 1 }), universeFrame(), HOME, TODAY, undefined, how);
  if (!found.ok) throw new Error(found.error.message);
  return found.value.params;
};

it('draws the measured Milky Way with the catalogue\'s stars and the Sun when the real sky is switched on, and only generated ones otherwise', () => {
  const generated = homeIn(NONE), real = homeIn(laid);
  expect(generated.solarNeighbourhood ?? false).toBe(false);
  expect(real).toEqual({ ...tiered(structuredClone(MILKY_WAY_RECORD.drawn!), 'desktop_96k'), solarNeighbourhood: true, sun: true });
  const starsOf = (params: typeof real) => generateBaseStars(buildGalaxyStructureContext(params), 1e-3, 0, 0);
  const none = starsOf(generated), drawn = starsOf(real), catalogue = realNearStars();
  expect(drawn.count - none.count).toBe(catalogue.length + 1);
  const sirius = catalogue.reduce((a, b) => b.visualMag < a.visualMag ? b : a), row = (drawn.count - 1 - catalogue.length + sirius.index) * STELLAR_POINT_FLOATS;
  const awayPc = Math.hypot(...SUN_POSITION.map((sun, axis) => (drawn.buf[row + axis]! - sun) * galaxyScale(real) * 1000));
  // source: ESA SP-1200, Sirius (HIP 32349), parallax 379.21 mas and V = -1.44
  expect(awayPc).toBeCloseTo(1000 / 379.21, 1);
  expect(sirius.visualMag).toBeCloseTo(-1.44, 0);
});
