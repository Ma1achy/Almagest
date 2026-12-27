/** The galaxy behind a hole: the far sky's store (engine/volume/far-sky.ts) as the sky that the hole's bent rays read (kinds/black-hole/layer.ts, SkyReader). */
import { SKY_FROM, type SkyReader } from './sky-reader';
interface BackgroundSky {
  reader: SkyReader['bindings'];
  ask: SkyReader['ask'];
  readonly stats: { tiles: number; lists: number };
}

/** The five bindings of far-sky-light.wgsl, in the order of FarSky.reader(). */
const NAMES = ['var<uniform> fs_view: FsView', 'var fs_light: texture_2d_array<f32>', 'var fs_dist: texture_2d_array<f32>', 'var<storage, read> fs_map: array<vec2u>', 'var<storage, read> fs_eye: array<vec4f>'] as const;
/** `light`: far-sky-light.wgsl with its imports put in. */
export const behindCode = (light: string) => `${NAMES.map((n, i) => `@group(0) @binding(${SKY_FROM + i}) ${n};`).join('\n')}\n${light}`;
export const galaxyBehind = (sky: BackgroundSky, code: string): SkyReader =>
  ({ code, bindings: () => sky.reader(), stamp: () => `${sky.stats.tiles} ${sky.stats.lists}`, ask: (who, directions, radians) => sky.ask(who, directions, radians) });
