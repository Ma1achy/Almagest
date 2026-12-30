import pathsWgsl from '../../../../engine/render/light/lens/path/paths.wgsl?raw';
import hostWgsl from '../bent-host.wgsl?raw';
import discWgsl from '../disc.wgsl?raw';
import kindWgsl from '../kind.wgsl?raw';
import { rowsWgsl } from '../disc/rows';

export const marchCode = () => ['const HD_WHOLE = true;\nconst HD_FED = false;', kindWgsl, rowsWgsl, discWgsl, pathsWgsl, hostWgsl].join('\n');
