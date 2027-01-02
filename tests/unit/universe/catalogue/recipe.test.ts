import { expect, it } from 'vitest';
import { webTile, webTileName } from '../../../../src/engine/simulate/web/work';
import { openAddress } from '../../../../src/session/workers/address';
import { HOME } from '../../../../src/universe/address/home';
import { keyOf, openCatalogue } from '../../../../src/universe/catalogue';
import { shortOf } from '../../../../src/universe/catalogue/hosts';
import { TILE, type Vec3 } from '../../../../src/universe/interface';
import { catalogueCauses } from '../../../../src/session/web/recipe';
import { NONE } from '../../../../src/universe/common';
import { cosmologyIn } from '../../../../src/universe/cosmology';
import { valueOf } from '../../names/value';

it('uses the recipe expansion for catalogue dates, light and tile work', async () => {
  const seed = 1, how = { ...NONE, systems: { 'cosmos.hubbleOver100': 0.82 } };
  const law = cosmologyIn(how), causes = catalogueCauses(how);
  const { sky, near, now } = valueOf(await openAddress({ seed, at: keyOf(HOME), how }));
  const original = openCatalogue({ seed });
  expect(now.eta).toBe(law.etaNowMpc);
  expect(sky.cosmology.etaNow).toBe(law.etaNowMpc);
  expect(sky.cosmology.chiMax).not.toBe(original.cosmology.chiMax);

  const record = valueOf(sky.recordNow(HOME, now.eta));
  expect(record.galaxy.t).toBe(law.ageGyr(0));
  const { cell, offset } = record.place;
  const observer = { cell: [cell[0] + 40, cell[1], cell[2]] as typeof cell, offset };
  const delayed = valueOf(sky.recordNow(HOME, now.eta, false, observer));
  expect(delayed.eta).toBeLessThan(now.eta);
  expect(delayed.galaxy.t).toBeCloseTo(law.ageGyr(law.redshiftAtEtaMpc(delayed.eta)), 10);

  const ask = { ...near.key, now, seed, causes };
  expect(webTileName(ask)).not.toEqual(webTileName({ ...ask, causes: undefined }));
  expect(valueOf(webTile(ask)).rows).toEqual(near.rows);
  expect(original.load(sky.save())).toMatchObject({ ok: false, error: { kind: 'universe' } });
  const restored = openCatalogue({ seed, causes });
  valueOf(restored.load(sky.save()));
  expect(valueOf(restored.recordNow(HOME, now.eta))).toEqual(record);
}, 60000);

it('names the list of a tile that is not as long as its count says', () => {
  const sky = openCatalogue({ seed: 1 }), tile = valueOf(sky.hosts(HOME.level, HOME.cell.map(c => Math.floor(c / TILE)) as Vec3));
  expect(shortOf(tile)).toBe('');
  expect(shortOf({ ...tile, pull: tile.pull.slice(3) })).toBe(`pull ${3 * tile.count - 3}`);
});
