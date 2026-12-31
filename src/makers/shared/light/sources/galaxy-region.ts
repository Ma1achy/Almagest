import { succeeded, type Result } from '../../../../core/result';
import { chosenDesign } from '../../../../universe/address/design';
import type { AnswerFault, PlaceAsked, Take } from '../../../../universe/address/faces';
import type { Common } from '../../../../universe/common';
import type { GalaxyRecord } from '../../../../universe/interface';
import type { WebRegionRecord } from '../records';
import { galaxyRecordOf } from '../resolve';

export async function galaxyRegion(take: Take, how: Common, asked: PlaceAsked, found: GalaxyRecord): Promise<Result<WebRegionRecord, AnswerFault>> {
  const { address } = asked;
  if (chosenDesign(how, address) === undefined) return succeeded(galaxyRecordOf(address, found));
  const laws = await take('galaxy');
  if (!laws.ok) return laws;
  const drawn = await laws.value.of(asked);
  if (!drawn.ok) return drawn;
  const { params, record: { causes } } = drawn.value;
  return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: params, stellarMassMsun: causes.stellarMassMsun, haloMassMsun: causes.haloMassMsun, sfrMsunYr: causes.sfrMsunPerYr, redshiftZ: found.galaxy.z });
}
