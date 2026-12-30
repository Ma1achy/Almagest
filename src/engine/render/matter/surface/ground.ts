import neighbours from './neighbours.wgsl?raw';
import { matterCode } from '../compose';
import { FAMILIES } from '../../../simulate/matter/families/index';
import { GROUND_CELL_M, GROUND_WORDS } from './ground-rows';

export {
  GROUND_CELL_M,
  NEAR_BYTES,
  WIDEST_M,
  groundEye,
  groundRows,
  groundWords,
  type GroundPlace,
} from './ground-rows';

const USED = new Set(['grains', 'crystal', 'layered', 'courses']);

const groundKernel = (own: string): string => `const GROUND_WORDS = ${GROUND_WORDS}u;\nconst GROUND_CELL = ${GROUND_CELL_M}.0;\n${matterCode(FAMILIES, USED).replaceAll('matter_table[', 'near_ground.words[').replace(
  /\bplanck\b/g,
  'matter_planck'
)}\n${own}`;

export const groundMatterCode = (own: string) => groundKernel(own + '\n' + neighbours);

// source: Roberts R2 sequence, 2^32 times the inverse plastic constant and its square, rounded to integers.
export const groundPhaseWgsl = `
fn groundPhase(k: u32) -> vec2u { return k * vec2u(3242174889u, 2447445414u); }
`;

export const groundStatsCode = (): string => groundKernel(`
${groundPhaseWgsl}
struct NearGround {
  head: array<vec4f, 3>,
  mean: array<vec4f, 10>,
  spread: array<vec4f, 10>,
  words: array<vec4u, GROUND_WORDS>,
}
@group(0) @binding(0) var<storage, read_write> near_ground: NearGround;

@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= 10u || near_ground.mean[i].w <= 0.0) { return; }
  let cause = Cause(0.0, 0.5, 1.0, near_ground.head[2].x);
  var mean = mat_at(i, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 30.0, cause);
  if (i == 8u) {
    let keep = 1.0 - mean.share.w;
    mean.share = vec4f(mean.share.xyz / keep, 0.0);
  }
  let whole = matter_skin(mean).sent;
  var sum = vec3f(0.0);
  var all = 0.0;
  for (var k = 0u; k < 800u; k++) {
    let phase = groundPhase(k);
    let p = vec3f(vec2f(phase) * (GROUND_CELL / 4294967296.0) - 0.5 * GROUND_CELL, 0.0);
    var m = mat_at(i, p, vec3f(0.0, 0.0, 1.0), 0.001, cause);
    let part = select(1.0, 1.0 - m.share.w, i == 8u);
    if (part < 1e-3) { continue; }
    if (i == 8u) { m.share = vec4f(m.share.xyz / part, 0.0); }
    let sent = matter_skin(m).sent;
    sum += part * sent / max(whole, vec3f(1e-3)) * (1.0 + 0.7 * (m.open / mean.open - 1.0));
    all += part;
  }
  near_ground.mean[i] = vec4f(whole, mean.open);
  near_ground.spread[i] = vec4f(mean.rough * mean.rough, select(vec3f(1.0), sum / all, all > 0.0));
}
`);
