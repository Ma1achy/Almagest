import { scale, unit } from '../../core/math/vec';
import { broken, failed, succeeded } from '../../core/result';
import { byName } from '../../core/random/chain';
import type { Waters } from '../../makers/land/waters/gives';
import { SOUND_RECORDS } from '../../makers/shared/sound/records/catalogue';
import { causesOf } from '../../makers/shared/sound/records/form';
import type { Answer, PlaceAsked } from '../../universe/address/faces';
import { placeParts } from '../../universe/address/place-key';
import type { SoundRay, SoundHit, SoundSource, SoundSpot } from './gives';

export function waterSources(
  waters: Answer<Waters>, ray: (query: SoundRay) => Answer<SoundHit | null>,
  { address }: PlaceAsked, seed: number, spot: SoundSpot, reachM: number, most: number,
): Answer<readonly SoundSource[]> {
  if (!Number.isFinite(reachM) || reachM < 0 || !Number.isSafeInteger(most) || most < 0) {
    return failed({ kind: 'outside-law', law: 'sound source range', says: 'Give a nonnegative reach in metres and a whole source limit.' });
  }
  if (!most) return succeeded([]);
  if (!waters.ok) return waters;
  const sampled = waters.value.at(spot);
  if (!sampled.ok) return sampled;
  const water = sampled.value;
  if (!water.surfacePresent) return succeeded([]);
  const river = water.bodyKind === 'river', law = river ? 'stream' : 'surf';
  const powerWm2 = river ? water.sound.streamTurbulencePowerWm2 : water.sound.surfAcousticPowerWm2;
  if (powerWm2 === 0) return succeeded([]);
  const parts = placeParts(address), { areaM2, worldRadiusM, heightM, cellM } = spot;
  if (!parts.ok || !parts.value.ground || areaM2 === undefined || !(areaM2 > 0 && Number.isFinite(areaM2)) ||
      worldRadiusM === undefined || !(worldRadiusM > 0 && Number.isFinite(worldRadiusM)) ||
      heightM === undefined || !Number.isFinite(heightM)) {
    return failed({ kind: 'part-not-in-yet', what: 'addressed water footprint with area, body radius and listening height' });
  }
  if (Math.abs(water.surfaceLevelM - heightM) > reachM) return succeeded([]);
  if (water.liquid !== 'water' && water.liquid !== 'brine') {
    return failed({ kind: 'part-not-in-yet', what: `source law for ${water.liquid ?? 'this liquid'}` });
  }
  const record = SOUND_RECORDS.get(law);
  if (!record) return broken(`the sound catalogue contains ${law}`);
  const causes = causesOf(record, river ? { flowMs: water.flowSpeedMS } : { waveM: water.wave.significantHeightM, waveS: water.wave.peakPeriodS });
  if (!causes.ok) {
    return failed({ kind: 'outside-law', law, says: JSON.stringify(causes.error) });
  }
  const up = unit(spot.direction), atM = scale(up, worldRadiusM + water.surfaceLevelM);
  const bed = river ? succeeded(null) : ray({ fromM: atM, direction: scale(up, -1), reachM: water.depthM + cellM, cellM });
  if (!bed.ok) return bed;
  if (!river && !bed.value) return failed({ kind: 'part-not-in-yet', what: 'material beneath the breaking water' });
  const stuffs = bed.value && { shore: bed.value.stuff ?? bed.value.stuffId };
  return succeeded([{ address, record, atM, powerW: powerWm2 * areaM2,
    make: { law, seed: byName(seed, 'part', address), numbers: causes.value, ...(stuffs ? { stuffs } : {}) } }]);
}
