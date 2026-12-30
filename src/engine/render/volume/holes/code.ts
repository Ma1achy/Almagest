import discWgsl from './disc.wgsl?raw';
import hostWgsl from './bent-host.wgsl?raw';
import kindWgsl from './kind.wgsl?raw';
import pathsWgsl from './paths.wgsl?raw';
import { rowsWgsl } from './rows';

export const marchCode = () => ['const HD_WHOLE = true;\nconst HD_FED = false;', kindWgsl, rowsWgsl, discWgsl, pathsWgsl, hostWgsl].join('\n');
