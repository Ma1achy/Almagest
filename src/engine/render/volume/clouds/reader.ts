import lattice from '../../../../core/random/lattice.wgsl?raw';
import { wgslPart } from '../../gpu/wgsl-modules';
import config from './config.wgsl?raw';
import pages from './pages.wgsl?raw';
import puffs from './puffs.wgsl?raw';
import region from './region.wgsl?raw';
import sunvol from './sunvol.wgsl?raw';
import voxels from './voxels.wgsl?raw';

const stores = `
@group(0) @binding(0) var<storage, read> sky_store: array<vec4f>;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
`;

export const skyReaderCode = () => [stores, wgslPart(region, 'skyReader'), lattice, config, pages, voxels, puffs, wgslPart(sunvol, 'cloudOnly')].join('\n');
