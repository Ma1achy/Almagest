import pathsWgsl from '../../../../engine/render/light/lens/path/paths.wgsl?raw';
import numbersWgsl from '../../../../core/math/numbers.wgsl?raw';
import discWgsl from '../disc.wgsl?raw';
import { rowsWgsl } from '../disc/rows';
import hostWgsl from '../bent-host.wgsl?raw';
import kindWgsl from '../kind.wgsl?raw';
import lookWgsl from '../look.wgsl?raw';
import hitsWgsl from './hits.wgsl?raw';

export const marchCode = (fed: boolean) => [`const HD_WHOLE = true;\nconst HD_FED = ${fed};`, numbersWgsl, kindWgsl, rowsWgsl, discWgsl, pathsWgsl, hostWgsl].join('\n');
export const hitsCode = () => [lookWgsl, hitsWgsl].join('\n');
