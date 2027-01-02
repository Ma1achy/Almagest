import * as det from '../../../../core/math/det';
import { sizeAt } from '../../../../makers/life/flora/grow';
import { TREES } from '../../../../makers/life/flora/trees/all';
import { STANDS, type FormKey } from './form';

export function tallOf(form: FormKey): number {
  if (form.log) return 2 * form.log.r;
  const species = TREES[form.species]!;
  const place = form.as ?? STANDS[form.stand]!;
  const crowding = 1 + 0.22 * place.crowd * (species.form === 'crown' ? 1 : 0.3);
  return species.H * sizeAt(place.age).h * crowding * det.pow((form.g / 10), -0.33);
}
