// source: commit f69cebb74
import * as det from '../../../../../core/math/det';
import { birthSite } from '../../physics/gas/structure/births';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';

export function projectedBirth(field: AnalyticDiscGas, donor: ObRootDonor, ageMyr: number) {
  const [x, y] = donor.positionHr;
  const weight = Math.sqrt(donor.luminosity1e6LsunR) * det.exp(-Math.max(0, ageMyr - 3) / 2.4);
  const birth = birthSite(field, donor.id.candidateIndex, field.frame.params.seed >>> 0);
  const dx = x * field.kpcPerUnit - birth.r * det.cos(birth.phi);
  const dy = y * field.kpcPerUnit - birth.r * det.sin(birth.phi);
  return { weight, birth, dx, dy };
}
