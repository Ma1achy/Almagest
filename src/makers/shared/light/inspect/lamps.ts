import { failed, succeeded, type Result } from '../../../../core/result';
import { len, unit, type Vector3 } from '../../../../core/math/vec';
import type { Answer } from '../../../../universe/address/faces';
import type { SpectralBand } from '../face';
import type { SpectrumAsk, SpectrumFault } from '../inspect';
import type { PlaceSourcesReading } from '../sources/records';
import { LAMP_FEEDS, type LampFeed, type LightOf, type LocalLamps } from '../gives';

function vector(value?: string): Vector3 | undefined {
  const parts = value?.split(',');
  if (parts?.length !== 3 || parts.some(x => !x.trim())) return;
  const direction: Vector3 = [Number(parts[0]), Number(parts[1]), Number(parts[2])];
  const size = len(direction);
  if (size > 0 && Number.isFinite(size)) return unit(direction);
}

export function checkLampPower(reading: PlaceSourcesReading): Answer<number> {
  const { lamps, totalIrradianceWm2 } = reading;
  if (!lamps) return failed({ kind: 'part-not-in-yet', what: 'resolved lamps' });
  const packedWm2 = lamps.beams.reduce((sum, beam) => sum + beam.irradianceWm2, lamps.rest.irradianceWm2);
  const errorWm2 = Math.abs(packedWm2 - totalIrradianceWm2);
  // source: The lamp proof allows one per cent of the full incident power.
  if (!(Number.isFinite(totalIrradianceWm2) && errorWm2 <= .01 * totalIrradianceWm2))
    return failed({ kind: 'outside-law', law: 'Light', says: 'Lamp sum differs from all paths by ' + errorWm2 + ' W/m². Check the unresolved light.' });
  return succeeded(errorWm2);
}

export async function inspectLamps(ask: SpectrumAsk, address: string, light: LightOf,
  bands: readonly SpectralBand[]): Promise<Result<unknown, SpectrumFault>> {
  const { flags, moment } = ask;
  const direction = vector(flags.direction);
  const normal = vector(flags.normal ?? flags.direction), toEye = vector(flags.eye ?? flags.direction);
  const pixelRad = Number(flags.pixel), cellM = Number(flags.cell), heightM = Number(flags.height);
  const asymmetryG = Number(flags.asymmetry ?? 0);
  if (!direction || !normal || !toEye || !(pixelRad > 0 && pixelRad <= Math.PI && Number.isFinite(heightM)
    && cellM > 0 && Number.isFinite(cellM) && Math.abs(asymmetryG) < 1))
    return failed({ kind: 'usage', say: 'Give --direction x,y,z, --height metres, --cell metres and --pixel radians. Use nonzero vectors and an asymmetry between -1 and 1.' });
  const feeds: LampFeed[] = [];
  for (const name of flags.from?.split(',') ?? []) {
    const feed = LAMP_FEEDS.find(id => id === name.trim());
    if (!feed) return failed({ kind: 'usage', say: 'Choose lamp sources from ' + LAMP_FEEDS.join(', ') + '.' });
    feeds.push(feed);
  }
  const spot = { direction, cellM, heightM }, sample = { pixelRad, normal, toEye, asymmetryG };
  let extra: LocalLamps = {};
  const patches = flags.patches?.split(',').map(s => s.trim()) ?? [];
  if (feeds.length || patches.length) {
    if (!light.gather) return failed({ kind: 'part-not-in-yet', what: 'lamp sources at ' + address });
    const gathered = await light.gather(feeds, patches, spot);
    if (!gathered.ok) return gathered;
    extra = gathered.value;
  }
  const readings = [];
  for (const band of bands) {
    const reading = light.sources(band, spot, { ...extra, sample });
    if (!reading.ok) return reading;
    const checked = checkLampPower(reading.value);
    if (!checked.ok) return checked;
    const { lamps, totalIrradianceWm2, strong } = reading.value;
    const row = { bandId: band.id, totalIrradianceWm2, errorWm2: checked.value };
    if (ask.args[0] === 'doctor') readings.push(row);
    else if (ask.args[0] === 'why') readings.push({ ...row, lamps,
      paths: strong.map(({ address, viaAddress, lightDelayS, emittedMoment, visibleShare, airTransmittance, irradianceWm2, parts }) =>
        ({ address, viaAddress, lightDelayS, emittedTicks: String(emittedMoment), visibleShare, airTransmittance, irradianceWm2, parts })) });
    else readings.push({ ...row, lamps });
  }
  return succeeded({ address, momentTicks: String(moment), spot, sample, feeds, patches, bands: readings,
    ...ask.args[0] === 'doctor' && { state: 'healthy', says: 'Lamp power agrees with the full sum within one per cent.' } });
}
