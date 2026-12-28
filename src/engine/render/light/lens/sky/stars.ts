import starsWgsl from './stars.wgsl?raw';
import { withPart, type MarkedPart } from '../../../volume/shader-part';

export const STAR_BEND_BINDING = 10, STAR_BEND_BYTES = 560;
const part: MarkedPart = {
  id: 'star bend',
  at: { star_second: 'let second = w_lod < 0.;\nw_lod = abs(w_lod);', star_seen: 'let seen_at = star_seen(vec3f(mu_v.xy, mu_v.z - obs.screen_cfg.z), second);\nmu_v = vec3f(seen_at.at.xy, seen_at.at.z + obs.screen_cfg.z);\nemitted *= seen_at.gain;\nif (seen_at.gain <= 0.0) { tile_bounds[idx] = vec4u(0u); return; }' },
  module: `@group(0) @binding(${STAR_BEND_BINDING}) var<uniform> star_bend: StarBend;\n${starsWgsl}`,
};
export const bentStars = (source: string): string => withPart(source, part);
