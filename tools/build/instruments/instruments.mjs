import { readFileSync } from 'node:fs';

const root = new URL('../../../data/instruments/', import.meta.url);
export const readData = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
export const registry = readData('registry.json');
const grid = readData('../../src/generated/default_sed_v2.json').scrubber.wavelength_um;

// Deposit native trapezoids onto neighbouring SED nodes. Sampling T at the
// nodes instead would lose entire narrow filters between adjacent wavelengths.
export function integrate(f) {
  const samples = readFileSync(new URL(f.csv, root), 'utf8').trim().split(/\r?\n/).slice(1)
    .map(line => line.split(',').map(Number));
  if (samples.length !== f.n_points) throw Error(f.id);
  const mass = grid.map(() => 0);
  let j = 1, photon = 0;
  for (const [i, [a, t]] of samples.entries()) {
    const um = a / 10000;
    const width = ((samples[i+1]?.[0] ?? a) - (samples[i-1]?.[0] ?? a)) / 2;
    const counts = t * width / a;
    photon += counts;
    // SVO energy responses measure power. Their equivalent photon
    // throughput is proportional to T/lambda (normalisation cancels).
    const weight = f.svo_detector_type === 'energy_counter' ? counts / um : counts;
    while (j < grid.length - 1 && grid[j] < um) j++;
    const fraction = Math.max(0, Math.min(1, (um - grid[j-1]) / (grid[j] - grid[j-1])));
    mass[j-1] += weight * (1 - fraction);
    mass[j] += weight * fraction;
  }
  const total = mass.reduce((a,b) => a+b);
  const pivot = Math.sqrt(mass.reduce((sum,m,i) => sum + m * grid[i] ** 2, 0) / total);
  const weights = mass.flatMap((m,i) => m ? [[i, m / total]] : []);
  // The registry's derived ZP is always the raw photon integral, even
  // for the legacy MegaCam i curve labelled energy by SVO.
  const area = f.zp_derivation?.area_cm2 ??
    ({effective_area_m2: 10000, effective_area_cm2: 1})[f.throughput_kind];
  const derived = area ? 2.5 * Math.log10(3631e-26 / 6.62607015e-34 * area / 10000 * photon) : null;
  // MegaCam publishes the two filter generations under the instrument.
  const [name, generation = 'gen3'] = f.id.split('.')[1].split('_');
  const official = f.instrument_id === 'cfht_megacam'
    ? registry.instruments.find(i => i.instrument_id === f.instrument_id)
      .per_band[name]?.['zeropoint_instrumental_' + generation]
    : f.research?.zeropoint_instrumental;
  let zeroPoint = derived;
  if (official?.status === 'verified') {
    if (official.unit.startsWith('AB mag')) zeroPoint = official.value;
    if (official.unit === 'Vega mag for 1 e-/s') zeroPoint = official.value + f.research.vega_to_ab_offset.value;
    if (official.value?.ab) zeroPoint = official.value.ab;
  }
  // Match the AB photon mass used by the SED integration, including
  // the extra inverse wavelength for SVO energy responses.
  const psfWavelengthsUm = [];
  let cumulative = 0;
  for (const [i, [a, t]] of samples.entries()) {
    const width = ((samples[i+1]?.[0] ?? a) - (samples[i-1]?.[0] ?? a)) / 2;
    const counts = t * width / a;
    cumulative += f.svo_detector_type === 'energy_counter' ? counts / (a / 10000) : counts;
    while (psfWavelengthsUm.length < 17 && cumulative >= total * (psfWavelengthsUm.length + .5) / 17)
      psfWavelengthsUm.push(a / 10000);
  }
  if (psfWavelengthsUm.length !== 17) throw Error('Invalid response ' + f.id);
  return { pivot, weights, derived, zeroPoint, psfWavelengthsUm };
}
