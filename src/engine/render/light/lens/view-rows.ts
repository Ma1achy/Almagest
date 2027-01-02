import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import { Table } from '../../../../core/memory/table';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import rayStepWgsl from '../../../../core/math/integration/ray-step.wgsl?raw';
import viewWgsl from './view/project.wgsl?raw';
import lookWgsl from './view/look.wgsl?raw';
import noiseWgsl from './sky/noise.wgsl?raw';
import kerrWgsl from './path/kerr.wgsl?raw';
import pathWgsl from './shaders/path.wgsl?raw';
import mediumWgsl from './shaders/medium.wgsl?raw';
import clusterWgsl from './cluster.wgsl?raw';
import observerWgsl from './view/observer.wgsl?raw';
import roundWgsl from './view/round.wgsl?raw';
import stationWgsl from './view/station.wgsl?raw';
import fallWgsl from './view/fall.wgsl?raw';
import type { TracePart } from '../../worlds/trace-part.gpu';
import { ARCSEC } from '../../../simulate/light/lens/mass/cluster';
import type { StarSky } from './sky/points';
import type { Slide } from './view/slide';
import { type Bent } from '../../../simulate/light/lens/scene';

export type Kind = Bent['kind'];
export const BentViewRows = new Table(
  'BENT_VIEW',
  {
    right: ['x', 'y', 'z', 'width'],
    up: ['x', 'y', 'z', 'height'],
    fwd: ['x', 'y', 'z', 'pixel'],
    x: ['x', 'y', 'z', 'colour'],
    y: ['x', 'y', 'z', 'beaming'],
    z: ['x', 'y', 'z', 'first'],
    eye: ['x', 'y', 'z', 'g'],
    white: ['r', 'g', 'b', 'side'] } as const
);
// source: BentLook and Observer uniform layouts
export const BentLookRows = new Table(
  'BENT_LOOK',
  { head: ['on', 'hide:u32', 'moves', 'kelvin'], exponent: ['r', 'g', 'b'], axis: ['x', 'y', 'z', 'w'], boost: ['x', 'y', 'z', 'w'], shown: ['x', 'y', 'z', 'w'], own: ['x', 'y', 'z', 'w'] } as const
);
// source: SkyReader binding layout
export const OWN = 6, SKY = 14;
const bind = (n: number, what: string) => `@group(0) @binding(${OWN + n}) var${what};`;
const RAYS: Record<Kind, string> = {
  path: `// #import ./path.wgsl
// #import ../sky/noise.wgsl
${bind(0, '<storage, read> path_mass: array<PathMass>')}
${bind(1, '<storage, read> path_ball: array<PathBall>')}
${bind(2, '<uniform> path_count: vec4u')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let e = path_end(view.eye.xyz, d);
  if (e.state == PATH_UNDECIDED) { return BentRay(d, 0.0, vec3f(0.0), BENT_UNDECIDED); }
  if (e.state == PATH_DARK) { return BentRay(d, 0.0, vec3f(0.0), BENT_DARK); }
  if (e.state == PATH_SKY) { return BentRay(e.d, view.eye.w, vec3f(0.0), BENT_SKY); }
  // a star behind the hole: darker toward its edge, with broad patches (shade of the study's scene.py)
  let b = path_ball[e.ball]; let n = (e.hit - b.at) / b.radius; let mu = max(-dot(n, e.d), 0.0);
  return BentRay(e.d, 1.0, heat(b.glow.x * view.eye.w) * (1.0 - b.limb * (1.0 - mu)) * (1.0 + 0.30 * old_fbm(n * 3.0, 3.0, 0.0, i32(b.glow.y), 5)), BENT_OWN);
}`,
  cluster: `// #import ../cluster.wgsl
${bind(0, '<storage, read> cluster_mass: array<ClusterMass>')}
${bind(1, '<storage, read> cluster_term: array<vec2f>')}
${bind(2, '<storage, read> cluster_light: array<ClusterLight>')}
${bind(3, '<uniform> cluster: ClusterHead')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay { return BentRay(d, 1.0, cluster_seen(p * ${(1 / ARCSEC).toFixed(4)} + view.eye.xy) * view.white.xyz, BENT_OWN); }`,
  flight: `// #import ../view/observer.wgsl
// #import ../view/station.wgsl
${bind(0, '<uniform> bent_eye: Observer')}
${bind(1, '<uniform> bent_station: Station')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let s = boost_view(d, bent_eye); let g = select(own_g(s.dir, bent_eye), s.g, bent_eye.on.x == 1.0);
  if (bent_station.right.w > 0.5) {
    let S = bent_station; let w = s.dir.x * S.right.xyz + s.dir.y * S.up.xyz + s.dir.z * S.back.xyz; let gc = pow(g, view.x.w); let l = station_light(S, S.eye, w, view.fwd.w * 0.6, gc);
    if (l.w > 0.5) { return BentRay(s.dir, g, l.xyz * pow(g, 4.0 * view.y.w) / gc, BENT_OWN); }
  }
  return BentRay(s.dir, g, vec3f(0.0), BENT_SKY);
}`,
  warp: `// #import ../view/round.wgsl
${bind(0, '<storage, read> round_tab: array<vec2f>')}
${bind(1, '<uniform> round_map: Round')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay { let s = round_view(d, round_map); if (s.w <= 0.0) { return BentRay(d, 0.0, vec3f(0.0), BENT_DARK); } return BentRay(s.xyz, s.w, vec3f(0.0), BENT_SKY); }`,
  fall: `// #import ../view/fall.wgsl
${bind(0, '<uniform> bent_hole: Hole')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let s = hole_view(d, bent_hole);
  if (s.w <= 0.0) { return BentRay(d, 0.0, vec3f(0.0), BENT_DARK); }
  return BentRay(s.xyz, 1.0 / s.w, vec3f(0.0), BENT_SKY);
}`,
  space: `struct SpaceNet { width: u32, height: u32, step: u32, pad: u32 }
${bind(0, '<storage, read> space_ray: array<vec4f>')}
${bind(1, '<uniform> space_net: SpaceNet')}
fn bent_ray(p: vec2f, d: vec3f) -> BentRay {
  let at = vec2u(clamp(vec2f(p.x / view.fwd.w + 0.5 * view.right.w, 0.5 * view.up.w - p.y / view.fwd.w), vec2f(0.0), vec2f(view.right.w, view.up.w) - 0.5)) / space_net.step;
  let i = 2u * (min(at.y, space_net.height - 1u) * space_net.width + min(at.x, space_net.width - 1u));
  let a = space_ray[i]; let b = space_ray[i + 1u];
  if (b.y > 0.0) { return BentRay(d, 1.0, glow(b.y, 1.0) * b.z * view.white.xyz, BENT_OWN); }
  if (b.x == 0.0 || b.x == 2.0) { return BentRay(select(a.xyz, vec3f(-a.x, a.y, -a.z), b.x == 2.0), a.w, vec3f(0.0), BENT_SKY); }   // another sky, beyond a wormhole: this one, turned half round
  return BentRay(d, 0.0, vec3f(0.0), BENT_DARK);
}`,
};
const files = {
  'engine/render/light/lens/sky/noise.wgsl': noiseWgsl,
  'engine/render/light/lens/path/kerr.wgsl': kerrWgsl,
  'engine/render/light/lens/shaders/path.wgsl': pathWgsl,
  'engine/render/light/lens/shaders/medium.wgsl': mediumWgsl,
  'engine/render/light/lens/cluster.wgsl': clusterWgsl,
  'engine/render/light/lens/view/observer.wgsl': observerWgsl,
  'engine/render/light/lens/view/round.wgsl': roundWgsl,
  'engine/render/light/lens/view/station.wgsl': latticeWgsl + rayStepWgsl + stationWgsl,
  'engine/render/light/lens/view/fall.wgsl': fallWgsl };
export const viewCode = (kind: Kind, sky = '') => resolveWgslModule(
  'engine/render/light/lens/shaders/whole.wgsl',
  {
    ...files,
    'engine/render/light/lens/shaders/whole.wgsl': `${kind === 'cluster' ? viewWgsl.replace(/^\s*\/\/ #sky .*\n/gm, '')
      : viewWgsl.replace(/^(\s*)\/\/ #sky /gm, '$1')}\n${RAYS[kind]}\n${kind === 'cluster' ? '' : sky}` }
);

export const bentPart: TracePart = { id: 'bent', module: `${observerWgsl}\n${lookWgsl}`, at: {
  way: `bent_g = 1.0;
if (bent.moves > 0.5) {
  let s = boost_view(vec3f(d.x, -d.y, d.z), bent.eye); d = vec3f(s.dir.x, -s.dir.y, s.dir.z); bent_g = select(own_g(s.dir, bent.eye), s.g, bent.eye.on.x == 1.0); pixel *= s.g;
  ahead = d.z < -0.05; if (ahead) { p = d.xy / -d.z; len = length(vec3f(p, -1.0)); }
}`,
  ball: 'if (bent.on > 0.5 && ((bent.hide >> b.id) & 1u) == 1u) { continue; }',
  end: `if (bent.moves > 0.5) { let gc = pow(bent_g, bent.eye.on.y); light *= bent_glow(gc) / (gc * gc * gc) * pow(bent_g, 4.0 * bent.eye.on.z) / gc; }
if (bent.on > 0.5) {
  let seen = bitcast<vec4f>(textureLoad(hole_seen, id.xy, 0));
  light += through * seen.rgb;
  through *= seen.w;
}`,
} };
export interface SkyStars { key: string; stars: () => StarSky; slide: () => Slide }
