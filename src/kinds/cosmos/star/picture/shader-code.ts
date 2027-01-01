import erfWgsl from '../../../../core/math/integration/erf.wgsl?raw';
import rayStepWgsl from '../../../../core/math/integration/ray-step.wgsl?raw';
import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import netBuildWgsl from '../../../../engine/render/nebulae/net/build.wgsl?raw';
import netPassWgsl from '../../../../engine/render/nebulae/net/pass.wgsl?raw';
import srgbWgsl from '../../../../engine/render/shaders/srgb.wgsl?raw';
import noiseWgsl from '../../../../engine/render/shaders/star-noise.wgsl?raw';
import cellsWgsl from '../cells.wgsl?raw';
import curvesWgsl from '../corona/curves.wgsl?raw';
import coronaWgsl from '../corona/index.wgsl?raw';
import keepWgsl from '../corona/threads/keep.wgsl?raw';
import threadsWgsl from '../corona/threads/pass.wgsl?raw';
import fedStarWgsl from '../feeding/fed-star.wgsl?raw';
import feedingWgsl from '../feeding/index.wgsl?raw';
import gasWgsl from '../gas/star.wgsl?raw';
import giantWgsl from '../giant/index.wgsl?raw';
import giantRayWgsl from '../giant/ray.wgsl?raw';
import neutronWgsl from '../neutron/index.wgsl?raw';
import windWgsl from '../neutron/pulsar-wind.wgsl?raw';
import hydrogenWgsl from '../sun/hydrogen.wgsl?raw';
import fringeWgsl from '../sun/fringe.wgsl?raw';
import sunWgsl from '../sun/index.wgsl?raw';
import surfaceWgsl from '../sun/surface.wgsl?raw';
import {
  RESOLVED_DISC_PX, STAR_FLAG_CORONA_EUV, STAR_FLAG_CORONA_WHITE, STAR_FLAG_FEEDING, STAR_FLAG_GAS, STAR_FLAG_GIANT, STAR_FLAG_HALPHA,
  STAR_FLAG_NEUTRON, STAR_FLAG_PULSAR_WEB, STAR_FLAG_STAR_LIFE, STAR_FLAG_SUN,
} from './pack';
import composeWgsl from './compose.wgsl?raw';
import lineWgsl from './line.wgsl?raw';
import mattedStarWgsl from './matted-star.wgsl?raw';
import pulsarWebWgsl from './pulsar-web.wgsl?raw';
import overWgsl from './over.wgsl?raw';
import numbersWgsl from '../../../../core/math/numbers.wgsl?raw';
import presentWgsl from './present.wgsl?raw';
import starLifeWgsl from './star-life.wgsl?raw';

const adaptCorona = (code: string): string => code
  .replace(/@group\(0\)\s*@binding\(21\)\s*var\s+hole_seen\s*:\s*texture_2d<u32>;/g, '')
  .replace(/\bco_threads\(id\)/g, 'select(vec3f(0.0), co_threads(id), sc_has_threads)');

interface Family {
  readonly flags: number;
  readonly needs?: readonly FamilyName[];
  readonly code: () => string[];
  readonly absent: string;
}

type FamilyName = 'sun' | 'line' | 'corona' | 'life' | 'giant' | 'gas' | 'neutron' | 'web' | 'feeding';

const SEEN_NOTHING = 'vec4f(0.0)';
const FAMILIES: Readonly<Record<FamilyName, Family>> = {
  sun: { flags: STAR_FLAG_SUN,
    code: () => [surfaceWgsl.replace(/\bsun_poles\[(\w+)\]/g, 'sun_row(SUN_FIRST + $1)'), hydrogenWgsl.replace(/\bsun_proms\[i\]/g, 'sun_prom(i)'), sunWgsl, fringeWgsl],
    absent: `fn sun_light(b: Ball, normal: vec3f, mu: f32) -> vec3f { return b.glow; }
fn sun_fringe(b: Ball, d: vec3f, pixel: f32) -> vec3f { return vec3f(0.0); }` },
  line: { flags: STAR_FLAG_HALPHA, needs: ['sun'], code: () => [lineWgsl],
    absent: `fn sc_halpha_with_over(b: Ball, d: vec3f, m: vec3f, sinT: f32, cosT: f32, pixelRad: f32, id: vec2u, useOver: bool) -> vec4f { return ${SEEN_NOTHING}; }` },
  corona: { flags: STAR_FLAG_CORONA_EUV | STAR_FLAG_CORONA_WHITE, code: () => [adaptCorona(coronaWgsl)],
    absent: `fn co_look(b: Ball, d: vec3f, m: vec3f, sinT: f32, cosT: f32, pixelRad: f32, id: vec2u) -> vec4f { return ${SEEN_NOTHING}; }
fn co_white(b: Ball, d: vec3f, m: vec3f, sinT: f32, cosT: f32, id: vec2u) -> vec4f { return ${SEEN_NOTHING}; }` },
  life: { flags: STAR_FLAG_STAR_LIFE, needs: ['sun'], code: () => [starLifeWgsl, mattedStarWgsl],
    absent: 'fn sc_apply_star_life(baseNmgy: vec3f, b: Ball, d: vec3f, normal: vec3f, mu: f32, flags: u32, ax0: vec3f, ax1: vec3f, ax2: vec3f, h8: vec4f, h9: vec4f, h10: vec4f, h11: vec4f, h12: vec4f) -> vec3f { return baseNmgy; }' },
  giant: { flags: STAR_FLAG_GIANT, code: () => [giantRayWgsl, giantWgsl],
    absent: `struct GiantRay { light: vec3f, hit: f32, through: vec3f }
fn giant_seen(b: Ball, d: vec3f, m: vec3f, sinT: f32, cosT: f32, pixelRad: f32) -> GiantRay { return GiantRay(vec3f(0.0), 0.0, vec3f(1.0)); }` },
  gas: { flags: STAR_FLAG_GAS, code: () => [gasWgsl],
    absent: `struct GsSeen { light: vec3f, through: vec3f, hit: f32 }
fn gs_look(b: Ball, p: vec2f, d: vec3f, ahead: bool, id: vec2u) -> GsSeen { return GsSeen(vec3f(0.0), vec3f(1.0), 0.0); }` },
  neutron: { flags: STAR_FLAG_NEUTRON, code: () => [neutronWgsl, windWgsl],
    absent: `struct NsSeen { light: vec3f, through: f32, dist: f32 }
fn ns_look(b: Ball, p: vec2f, d: vec3f, ahead: bool, id: vec2u) -> NsSeen { return NsSeen(vec3f(0.0), 1.0, 0.0); }
fn pw_look(d: vec3f, id: vec2u) -> vec3f { return vec3f(0.0); }` },
  web: { flags: STAR_FLAG_PULSAR_WEB, code: () => [netPassWgsl, pulsarWebWgsl],
    absent: 'fn sc_pulsar_web(d: vec3f, b: Ball, h13: vec4f, h14: vec4f, h15: vec4f, id: vec2u) -> vec4f { return vec4f(0.0, 0.0, 0.0, 1.0); }' },
  feeding: { flags: STAR_FLAG_FEEDING, code: () => [feedingWgsl, fedStarWgsl],
    absent: `struct FdSeen { light: vec3f, through: f32, dist: f32 }
fn fd_look(p: vec2f, d: vec3f, ahead: bool, id: vec2u) -> FdSeen { return FdSeen(vec3f(0.0), 1.0, 0.0); }` },
};
const names = Object.keys(FAMILIES) as FamilyName[];
const EVERY = names.reduce((flags, name) => flags | FAMILIES[name].flags, 0);

export function starFamilies(flags: number): readonly FamilyName[] {
  const asked = names.filter(name => flags & FAMILIES[name].flags);
  return names.filter(name => asked.includes(name) || asked.some(other => FAMILIES[other].needs?.includes(name)));
}

export function starComposeCode(families: readonly FamilyName[] = starFamilies(EVERY)): string {
  return [
    latticeWgsl,
    erfWgsl,
    rayStepWgsl,
    srgbWgsl,
    noiseWgsl,
    cellsWgsl,
    `const SC_DISC_PX: f32 = ${RESOLVED_DISC_PX};`,
    composeWgsl,
    ...names.flatMap(name => families.includes(name) ? FAMILIES[name].code() : [FAMILIES[name].absent]),
  ].join('\n');
}

export function starThreadCode(): string {
  return [erfWgsl, curvesWgsl, threadsWgsl].join('\n');
}

export function starKeepCode(): string {
  return keepWgsl;
}

export function starOverCode(): string {
  return overWgsl;
}

export function starNetBuildCode(): string {
  return netBuildWgsl;
}

export function starPresentCode(): string {
  return [numbersWgsl, srgbWgsl, presentWgsl].join('\n');
}
