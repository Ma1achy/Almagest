import { failed, succeeded, type Result } from '../../../../core/result';
import { luminosityW } from '../../../../core/physics/light/stellar';
import { SUN_WATTS, stellarTrack } from '../../../../universe/ages/stellar-track';
import { SUN_KG, SUN_M } from '../../../../universe/systems/record';
import { closePair, type PairStar, type PairStart } from '../../../../universe/systems/stars/close-pair';
import { CLOSE_PAIRS, isClosePair, type KeptClose } from '../../../../universe/systems/stars/kept-close';
import { elapsedGyr } from '../../../../universe/time/now';
import type { Moment } from '../../../../universe/time/clock';

type CloseFault = { readonly kind: 'usage'; readonly say: string } | { readonly kind: 'outside-law'; readonly law: string; readonly says: string };

export function keptStart({ massSuns, apartSunRadii, ageGyr }: KeptClose): PairStart {
  const tracks = massSuns.map(mass => stellarTrack(mass, 0, ageGyr)), first = tracks[0]!;
  const stars = tracks.map(t => ({ massKg: t.massSuns * SUN_KG, radiusM: t.radiusSuns * SUN_M, luminosityW: t.luminositySuns * SUN_WATTS }) satisfies PairStar) as [PairStar, PairStar];
  const at = (gyr: number) => stellarTrack(massSuns[0], 0, gyr);
  return { ageGyr, stars, separationM: apartSunRadii * SUN_M, grown: { radiusM: gyr => at(gyr).radiusSuns * SUN_M, coreKg: first.finalRemnantMassSuns * SUN_KG, untilGyr: first.dates.giantTipGyr } };
}

export function inspectClosePair(name: string | undefined, moment: Moment, gyr?: string): Result<unknown, CloseFault> {
  if (!isClosePair(name)) return failed({ kind: 'usage', say: 'Give one of ' + Object.keys(CLOSE_PAIRS).join(', ') });
  const kept = CLOSE_PAIRS[name], start = keptStart(kept), pair = closePair(start);
  if (!pair.ok) return failed({ kind: 'outside-law', law: 'close pairs', says: pair.error.says });
  const ageGyr = gyr === undefined ? kept.ageGyr + elapsedGyr(moment) : Number(gyr);
  if (!Number.isFinite(ageGyr) || ageGyr < kept.ageGyr) return failed({ kind: 'usage', say: `Give --gyr as an age from ${kept.ageGyr}` });
  const now = pair.value.at(ageGyr);
  return succeeded({
    name: kept.name, ...now, luminositiesW: now.surfaces.map(s => luminosityW(s.radiusM, s.temperatureK)),
    dates: pair.value.dates, ends: pair.value.ends,
  });
}
