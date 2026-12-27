import { SKY_FROM, type SkyReader } from './reader';
interface BackgroundSky {
  reader: SkyReader['bindings'];
  ask: SkyReader['ask'];
  readonly stats: { tiles: number; lists: number };
}

const NAMES = ['var<uniform> fs_view: FsView', 'var fs_light: texture_2d_array<f32>', 'var fs_dist: texture_2d_array<f32>', 'var<storage, read> fs_map: array<vec2u>', 'var<storage, read> fs_eye: array<vec4f>'] as const;
export const behindCode = (light: string) => `${NAMES.map((n, i) => `@group(0) @binding(${SKY_FROM + i}) ${n};`).join('\n')}\n${light}`;
export const galaxyBehind = (sky: BackgroundSky, code: string): SkyReader =>
  ({ code, bindings: () => sky.reader(), stamp: () => `${sky.stats.tiles} ${sky.stats.lists}`, ask: (who, directions, radians) => sky.ask(who, directions, radians) });
