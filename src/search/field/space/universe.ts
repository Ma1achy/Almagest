import { keyOf } from '../../../universe/catalogue/index';
import { defaultCosmology } from '../../../core/physics/cosmology';
import { sample, spacing, TIDE } from '../../../universe/address/field';
import { foundAsPeaks } from '../../../universe/catalogue/hosts';
import { TILE, type Vec3 } from '../../../universe/interface';
import { entries, log, missing, share } from '../../field.ts';
import type { FieldSite } from '../site';

const pitchMpc = spacing(TIDE);
const epoch = entries('universe', 'epoch', 'one epoch', 'one growth factor', 'growth → catalogue and web');
const web = entries('universe', 'web', pitchMpc + ' Mpc', 'one squeeze', 'Sky.squeezed → catalogue search');
const early = entries('universe', 'web', pitchMpc + ' Mpc', 'one lattice read', 'Web.knot → peaks and pull');
const halo = entries('universe', 'halo', 'one halo', 'one record', 'Sky.recordNow → census and search');
const rate = entries('universe', 'halo', 'one mass', 'one mass function', 'defaultCosmology().haloesPerLnMassMpc3 and foundAsPeaks → lawHosts');
function initial(s: FieldSite, channel: number) {
  const node = s.point.webMpc!.map(x => x / pitchMpc) as Vec3;
  const cell = node.map(x => Math.floor(x / TILE)) as Vec3;
  return sample(s.source.pullTile(cell), channel, ...node);
}
const lengths = ['universe.length0', 'universe.length1', 'universe.length2'];
export const universeFields = [
  early('physics', 'initial', 'Initial density contrast', 'ratio', s => initial(s, 0)),
  ...['x', 'y', 'z'].flatMap((axis, i) => [
    early('physics', 'pull' + i, 'First order pull along ' + axis, 'Mpc at unit growth', s => initial(s, i + 1)),
    web('physics', 'length' + i, ['Shortest', 'Middle', 'Longest'][i] + ' stretch', 'ratio',
      s => s.source.sky.squeezed(s.point.webMpc!, s.source.growth, s.source.pullTile).lengths[i], ['universe.growth']),
    halo('physics', 'velocity' + i, 'Motion along ' + axis, 'km/s', s => s.record()!.velocity[i]),
  ]),
  epoch('physics', 'growth', 'Linear growth', 'ratio', s => s.source.growth),
  web('physics', 'density', 'Matter over mean', 'ratio', s => s.source.sky.densityAt(s.point.webMpc!, s.source.growth, s.source.pullTile), lengths, log),
  web('generation', 'shape', 'Web shape', 'kind', s => s.source.sky.shapeAt(s.point.webMpc!, s.source.growth, s.source.pullTile), lengths),
  halo('physics', 'halo', 'Halo mass', 'solar masses', s => s.record()!.galaxy.halo, [], log),
  halo('physics', 'accretion', 'Halo growth', 'solar masses/yr', s => s.record()!.galaxy.growth),
  halo('generation', 'satellite', 'Satellite', 'yes/no', s => Number(s.record()!.galaxy.satellite), [], share),
  halo('generation', 'group', 'Group centre', 'address', s => {
    const a = s.address.galaxy!;
    return keyOf({ ...a, path: a.path.slice(0, 1) });
  }),
  halo('generation', 'kind', 'Galaxy kind', 'kind', s => s.record()!.galaxy.kind),
  rate('generation', 'abundance', 'Halo abundance at this mass', 'per Mpc³ per ln mass',
    s => defaultCosmology().haloesPerLnMassMpc3(s.record()!.galaxy.halo, s.source.growth), ['universe.halo', 'universe.growth'], log),
  rate('generation', 'peaks', 'Share found as peaks at this mass today', 'share',
    s => foundAsPeaks(Math.log10(s.record()!.galaxy.halo)), ['universe.halo'], share),
  ...missing('universe', 'web', 'chemistry', 'Web follows total matter only', {
    elements: 'Elements in the web', gas: 'Ionised, atomic and molecular gas', dust: 'Dust between galaxies',
  }),
  ...missing('universe', 'web', 'physics', 'The displacement is not an acceleration', {
    gravity: 'Gravitational acceleration', potential: 'Potential', dark: 'Dark matter alone', pressure: 'Gas pressure',
    heat: 'Gas temperature', field: 'Magnetic field', cosmic: 'Cosmic rays', light: 'Local ionising light',
  }),
];
