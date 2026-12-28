import { elements } from '../../../universe/elements';
import { nebularTemperature } from '../../../makers/cosmos/galaxy/physics/gas/light/nebula';
import { leakedPhotons, lineMix, regionOxygen, regionPhotons, starTeff } from '../../../makers/cosmos/galaxy/scene/regions/hii-clusters';
import { entries, log, missing } from '../../field.ts';

const region = entries('nebula', 'region', 'one region', 'one record', 'HiiCluster → nebular fronts');
const lines = entries('nebula', 'region', 'one region', 'one line mix', 'lineMix → emission');
const inputs = ['nebula.photons', 'nebula.age', 'nebula.metals', 'nebula.mass', 'nebula.N', 'nebula.O', 'nebula.S'];
export const nebulaFields = [
  region('generation', 'clusters', 'Clusters sharing a front', 'count', s => 1 + s.region()!.others.length),
  region('generation', 'mass', 'Stellar mass in this front', 'solar masses', s => s.region()!.massMsun, [], log),
  region('generation', 'age', 'Cluster age', 'Myr', s => s.region()!.ageMyr),
  region('physics', 'photons', 'Ionising light', 'photons/s', s => s.region()!.q, ['nebula.mass', 'nebula.age'], log),
  region('physics', 'absorbed', 'Light used in the region', 'photons/s', s => regionPhotons(s.region()!), ['nebula.photons', 'nebula.age'], log),
  region('physics', 'leaks', 'Escaping light', 'photons/s', s => leakedPhotons(s.region()!), ['nebula.photons', 'nebula.age'], log),
  region('physics', 'density', 'Peak cloud density', 'H/cm³', s => s.region()!.nPeak, [], log),
  region('physics', 'size', 'Clump width', 'pc', s => s.region()!.sigmaPc, ['nebula.density'], log),
  region('physics', 'eddy', 'Eddy speed at one parsec', 'km/s', s => s.region()!.eddy),
  region('physics', 'pressure', 'External pressure over Boltzmann constant', 'K/cm³', s => s.region()!.pressure),
  region('chemistry', 'metals', 'Cloud oxygen over solar', 'dex', s => s.region()!.logZ, ['galaxy.oh']),
  region('chemistry', 'elements', 'Cloud mass in heavy elements', 'mass share', s => {
    const mix = s.region()!.elements;
    return mix && 1 - mix.H - mix.He;
  }, ['nebula.H', 'nebula.He'], log, true),
  ...elements.map(e => region('chemistry', e, e + ' in the birth cloud', 'mass share',
    s => s.region()!.elements?.[e], ['galaxy.' + e, 'nebula.age'], log)),
  region('physics', 'birthDensity', 'Gas at birth', 'H/cm³', s => s.region()!.bornIn?.[0]),
  region('physics', 'cloud', 'Giant cloud width', 'pc', s => s.region()!.cloudPc),
  lines('chemistry', 'oh', 'Oxygen used for emission', '12 + log₁₀(O/H)', s => regionOxygen(s.region()!.logZ), ['nebula.metals']),
  lines('physics', 'heat', 'Electron temperature', 'K', s => nebularTemperature(regionOxygen(s.region()!.logZ)), ['nebula.oh']),
  lines('physics', 'star', 'Hottest star', 'K', s => starTeff(lineMix(s.region()!).hot), ['nebula.mass', 'nebula.age']),
  lines('physics', 'electrons', 'Electron density', 'per cm³', s => lineMix(s.region()!).n, inputs, log),
  lines('physics', 'ionisation', 'Ionisation parameter', 'log₁₀ U', s => lineMix(s.region()!).log10U, inputs),
  lines('chemistry', 'oxygen', 'Oxygen line over H-alpha', 'ratio', s => lineMix(s.region()!).o3, inputs),
  lines('chemistry', 'sulphur', 'Sulphur lines over H-alpha', 'ratio', s => lineMix(s.region()!).s2, inputs),
  lines('chemistry', 'nitrogen', 'Nitrogen line over H-alpha', 'ratio', s => lineMix(s.region()!).n2, inputs),
  ...missing('nebula', 'region', 'chemistry', 'Line ratios do not specify abundances', {
    ice: 'Ice in grains', molecules: 'Molecular species',
  }),
  ...missing('nebula', 'region', 'physics', 'No reading on the region record', {
    cosmic: 'Cosmic rays', magnetic: 'Magnetic field',
  }),
];
