import { expect, it } from 'vitest';
import { groundRows } from '../../../../../../src/engine/render/matter/surface/ground-rows';
import { madeList } from '../../../../../../src/makers/land/planet-sites/made/index';
import { SUBSTANCES, substance } from '../../../../../../src/core/physics/matter/substances/index';
import { reflectance, type Substance } from '../../../../../../src/makers/land/planet-sites/land/spectra';
import { PAINT_UM } from '../../../../../../src/makers/land/planet-sites/land/paint';

const place = { seed: 1, gravity: 1.8, ageGyr: 1, air: false, rainMm: 0 };
const named = new Map(Object.values(SUBSTANCES).map(({ id }) => [substance(id), id]));

it('sends from each soil of a made world the colour that its map names', () => {
  const soils = [...new Set((['moon', 'ice', 'first-ice', 'first-moon', 'mars', 'first-mars', 'lava', 'first-lava'] as const).flatMap(kind => madeList(kind)))]
    .filter(name => !['shade', 'dark sand', 'dry ice', 'shale', 'sandstone', 'blue ice', 'old ice', 'gravel'].includes(name));
  expect(soils).toContain('lunar plain');
  for (const [i, row] of groundRows(soils, place).slice(0, soils.length).entries()) for (const um of PAINT_UM) {
    let sent = 0, all = 0;
    row!.sub.forEach((at, k) => { const id = named.get(at); if (id) { sent += row!.share[k]! * reflectance(id as Substance, um); all += row!.share[k]!; } });
    expect(Math.abs(sent / all / reflectance(soils[i]! as Substance, um) - 1), `${soils[i]} at ${um} um`).toBeLessThan(0.08);
  }
});
