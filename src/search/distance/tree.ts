import { readCatalogueRecord } from '../../universe/catalogue/read';
import { failed, succeeded } from '../../core/result';
import type { GalaxyLaws } from '../../makers/cosmos/galaxy/laws/face';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { galaxyScene, tiered } from '../../session/galaxy/scene';
import type { Answer } from '../../universe/address/faces';
import { openCatalogue } from '../../universe/catalogue';
import { catalogueAddress } from '../../universe/catalogue/address';
import { galaxiesOf } from '../../universe/census/causes';
import { cosmologyIn, oldestStar, type Common } from '../../universe/common';
import type { Moment } from '../../universe/time/clock';
import { lawsAt, nowIn } from '../../universe/time/now';
import { sharedField, type CatalogueField } from './members';
import { readDraw, readYoungStars } from './service';

export async function catalogueField(laws: GalaxyLaws, how: Common, moment: Moment, seed: number): Promise<Answer<CatalogueField>> {
  const law = cosmologyIn(how), now = nowIn(how, moment, law);
  const home = catalogueAddress(laws.record.address);
  const galaxy = laws.record.address, galaxySeed = laws.record.seed >>> 0;
  const oldestGyr = oldestStar(lawsAt(how, now, law));
  let params: ProceduralGalaxyParams;
  if (home.ok && now.eta !== law.etaNowMpc) {
    const causes = galaxiesOf(how);
    const record = await readCatalogueRecord({ seed, causes, address: home.value, now: { eta: now.eta } },
      () => openCatalogue({ seed, causes }));
    if (!record.ok) return failed({ kind: 'nothing-there', address: galaxy, what: record.error.message });
    params = galaxyScene(record.value.galaxy, laws.record.seed, undefined, now.eta, law);
  } else {
    params = tiered({ ...laws.params }, 'desktop_96k');
  }
  const draw = await readDraw({ galaxy, galaxySeed, params, oldestGyr }, home.ok ? { seed, how, etaMpc: now.eta } : undefined);
  if (!draw.ok) return draw;
  const young = await readYoungStars(laws, { seed, how }, moment);
  if (!young.ok) return young;
  return succeeded(sharedField(params, galaxySeed, oldestGyr, { galaxy, seed, moment, laws: () => laws }, draw.value));
}
