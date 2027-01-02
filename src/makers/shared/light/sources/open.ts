import { overDesign } from './design';
import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, Face, Take, UniverseAsked } from '../../../../universe/address/faces';
import { catalogueAddress } from '../../../../universe/catalogue/address';
import { keyOf } from '../../../../universe/rows';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import type { Common } from '../../../../universe/common';
import { cosmologyIn } from '../../../../universe/cosmology';
import { checkedCosmicGyr, cosmicGyrAt } from '../../../../universe/time/now';
import { timeLimitWords } from '../../../../universe/time/limit-words';
import type { LightOf } from '../gives';
import { holeLight } from '../adapters/system';
import { galaxyRecordOf } from '../resolve';
import { recordLight } from './answer';
import { systemLight } from './system';

import type { Moment } from '../../../../universe/time/clock';
import type { FirstLightRecord } from '../records';

export function skyLight(moment: Moment, how: Common): Result<FirstLightRecord, AnswerFault> {
  const age = checkedCosmicGyr(cosmicGyrAt(moment, how), 'light');
  if (!age.ok) return failed({ kind: 'outside-law', law: 'Cosmology', says: timeLimitWords(age.error) });
  const redshiftZ = cosmologyIn(how).redshiftAtAgeGyr(age.value);
  return succeeded({ kind: 'first-light', address: WHOLE_UNIVERSE, areaM2: 1, redshiftZ, observerBeta: 0 });
}

export function openLight(take: Take, { how }: UniverseAsked, includeWorks = false): Face<LightOf> {
  return { async of(asked): Promise<Result<LightOf, AnswerFault>> {
    const { address, moment } = asked;
    if (address === WHOLE_UNIVERSE) {
      const record = skyLight(moment, how);
      return record.ok ? succeeded({ ...recordLight(record.value, asked), overDesign }) : record;
    }
    const parsed = placeParts(address);
    if (!parsed.ok) return failed({ kind: 'nothing-there', address, what: 'place' });
    const parts = parsed.value;
    const halo = catalogueAddress(parts.galaxy);
    if (!halo.ok || keyOf(halo.value) !== parts.galaxy || placeKey(parts) !== address) {
      return failed({ kind: 'nothing-there', address, what: 'catalogue place' });
    }
    if (parts.thing || parts.ground) return failed({ kind: 'part-not-in-yet', what: 'material and temperature at ' + address });
    const ages = await take('ages');
    if (!ages.ok) return ages;
    const dated = await ages.value.of(asked);
    if (!dated.ok) return dated;
    const { phase, system, galaxy } = dated.value;
    if (phase === 'not yet' || phase === 'gone') return failed({ kind: 'nothing-there', address, what: 'source at this date' });
    if (parts.star && system) {
      if (!includeWorks) return systemLight(asked, parts, system, take);
      const works = await attemptAsync(() => import('./works'), cause => ({ kind: 'not-loaded' as const, face: 'light', why: String(cause) }));
      if (!works.ok) return works;
      const built = await works.value.builtLight(take, parts, moment, system.system.bodies);
      if (!built.ok) return built;
      return systemLight(asked, parts, system, take, built.value);
    }
    if (!parts.star && galaxy?.record) {
      const region = galaxyRecordOf(address, galaxy.record);
      const params = region.galaxyParams!;
      if (galaxy.record.nucleus > 0 || (params.agnStrength ?? 0) > 0 || (params.jetStrength ?? 0) > 0) {
        const holes = await take('holes');
        if (!holes.ok) return holes;
        const nucleus = await holes.value.of(asked);
        if (!nucleus.ok) return nucleus;
        return succeeded(recordLight({ ...region, nucleus: holeLight(address, params.seed, nucleus.value) }, asked));
      }
      return succeeded(recordLight(region, asked));
    }
    return failed({ kind: 'part-not-in-yet', what: 'dated light sources at ' + address });
  } };
}
