export * from './world';
import { rockWall as world } from './world';
import { resolveWgslImports } from '../../../engine/render/gpu/wgsl-imports.mjs';
import { drawnKind } from '../../../engine/run/things/kind';
import noiseWgsl from '../../../makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import skinNoiseWgsl from './shaders/skin-noise.wgsl?raw';
import drawWgsl from './draw.wgsl?raw';

const ROCK_WALL_WGSL_FILES: Readonly<Record<string, string>> = {
  'kinds/land/rock-wall/draw.wgsl': drawWgsl,
  'kinds/land/rock-wall/shaders/skin-noise.wgsl': skinNoiseWgsl,
  'makers/land/terrain/rock-look/solid/noise.wgsl': noiseWgsl,
  'core/random/lattice.wgsl': '',
};

const rockWallWgsl = resolveWgslImports(
  'kinds/land/rock-wall/draw.wgsl',
  path => ROCK_WALL_WGSL_FILES[path] ?? '',
);

export const rockWall = drawnKind(world, { wgsl: rockWallWgsl });
