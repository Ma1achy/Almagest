import { failed, succeeded, type Result } from '../../../../core/result';
import { blackAfterGyr, whiteDwarf } from '../../../../universe/systems/stars/cooling';

export function inspectCooling(suns: string | undefined, gyr: string | undefined): Result<unknown, { readonly kind: 'usage'; readonly say: string }> {
  const massSuns = Number(suns), sinceGyr = Number(gyr ?? 13.8);
  if (!(massSuns > .1 && massSuns < 1.4)) return failed({ kind: 'usage', say: 'Give a mass between 0.1 and 1.4 suns' });
  if (!(sinceGyr > 0 && Number.isFinite(sinceGyr))) return failed({ kind: 'usage', say: 'Give --gyr as a time since its end' });
  const { radiusSuns, luminositySuns, temperatureK, black } = whiteDwarf(massSuns, sinceGyr);
  return succeeded({ massSuns, sinceGyr, radiusSuns, luminositySuns, temperatureK, stage: black ? 'black dwarf' : 'white dwarf', blackAfterGyr: blackAfterGyr(massSuns) });
}
