import { failed, succeeded, type Result } from '../../../../core/result';
import type { SpectrumAsk, SpectrumFault } from '../inspect';
import { WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import type { SpectralBand } from '../face';
import { validateGivesReading, validateTakesReading } from '../reading';
import { lightAnswer } from '../sources/answer';
import { readSources } from './sources';
import { readSpectrum } from './pointer';

export async function askSpectrum(ask: SpectrumAsk, bands: readonly SpectralBand[]): Promise<Result<unknown, SpectrumFault>> {
  const [action, key] = ask.args;
  if (action === 'filters') return succeeded({ filters: (await import('./filters')).filterLegend(), unit: 'W/Hz' });
  const { filter, palette } = ask.flags;
  if (filter && (ask.flags.band || !['at', 'why', 'composite'].includes(action!)) || palette && (!filter || action !== 'composite')) {
    return failed({ kind: 'usage', say: 'Use filters alone with at, why or composite. A palette needs composite and filters.' });
  }
  if (action === 'composite' && !filter && bands.length !== 3) return failed({ kind: 'usage', say: 'Choose three bands in RGB order.' });
  if (action === 'legend') return succeeded({ bands, unit: 'W', densityUnit: 'W/Hz' });
  if (!action || !['at', 'composite', 'doctor', 'pointer', 'why', 'takes', 'sources', 'lamps', 'twelve'].includes(action)) {
    return failed({ kind: 'usage', say: 'Choose at, doctor, pointer, why, takes, sources, lamps, twelve, filters, composite or legend.' });
  }
  const address = key === 'sky' ? WHOLE_UNIVERSE : key ?? ask.address;
  if (address === null || address.startsWith('sample:')) {
    return failed({ kind: 'usage', say: 'Give a place address or use sky for the microwave background.' });
  }
  const face = await ask.take('light');
  if (!face.ok) return face;
  const { moment } = ask;
  const opened = await face.value.of({ address, moment });
  if (!opened.ok) return opened;
  const light = opened.value;
  if (action === 'lamps' || (action === 'why' || action === 'doctor') && ask.flags.pixel !== undefined)
    return (await import('./lamps')).inspectLamps(ask, address, light, bands);
  if (action === 'doctor') {
    for (const band of bands) {
      const emission = light.gives(band);
      if (!emission.ok) return emission;
      const shares = light.takes(band);
      if (!shares.ok) return shares;
      const power = lightAnswer(validateGivesReading(emission.value));
      if (!power.ok) return power;
      const partition = lightAnswer(validateTakesReading(shares.value));
      if (!partition.ok) return partition;
    }
    return succeeded({ address, momentTicks: String(moment), state: 'healthy', checkedBands: bands.length,
      says: 'Every watt has a cause and the shares of arriving power add to one.' });
  }
  if (filter) {
    const { filteredSpectrum } = await import('./composite');
    const result = filteredSpectrum(light, filter.split(',').map(id => id.trim()), action === 'composite', palette);
    return result.ok ? succeeded({ address, momentTicks: String(moment), ...result.value }) : result;
  }
  if (action === 'sources') {
    const readings = readSources(light, bands);
    return readings.ok ? succeeded({ address, momentTicks: String(moment), sources: readings.value }) : readings;
  }
  if (action === 'takes') {
    const readings = [];
    for (const band of bands) {
      const reading = light.takes(band);
      if (!reading.ok) return reading;
      readings.push(reading.value);
    }
    return succeeded({ address, momentTicks: String(moment), [action]: readings });
  }
  const report = readSpectrum(address, moment, bands, light);
  if (!report.ok || action !== 'composite') return report;
  return succeeded({ ...report.value, rgbWatts: report.value.bands.map(row => row.totalWatts) });
}
