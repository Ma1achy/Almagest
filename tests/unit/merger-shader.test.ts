import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { withCarried } from '../../src/photometric/volume/carried-wgsl';
import { MARCH_WGSL } from '../../src/photometric/volume/march-wgsl';
import { SAMPLE_WGSL } from '../../src/photometric/volume/sample-wgsl';
import abi from '../../src/shaders/photometric/generated/abi.wgsl?raw';
import types from '../../src/shaders/photometric/splat-types.wgsl?raw';
import spectra from '../../src/shaders/photometric/stellar-spectra.wgsl?raw';
import carried from '../../src/shaders/photometric/volume/carried.wgsl?raw';

function body(source: string, name: string) {
  const start = source.indexOf(`fn ${name}(`);
  if (start < 0) throw Error(name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

function evaluate(code: string, main: string) {
  const result = new Float32Array(16).fill(NaN);
  const shader = `${code}
@group(0) @binding(0) var<storage,read_write> output: array<vec4f>;
@compute @workgroup_size(1) fn main() { ${main} }`;
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', 1, { 0: [result] });
  return [...result];
}

it('keeps disc spectra when a tail changes the component tag, excluding satellites', () => {
  const result = evaluate(`${abi}
${types.match(/^const VOLUME_.*$/gm)!.join('\n')}
struct Clip { spheroid: vec4f }
var<private> clips: array<Clip,1>;
${body(types, 'population_member')}
${body(spectra, 'population')}`, `
    var sp: RadiativeSplat3D;
    sp.meta_word = with_component(with_archetype(0u, VOLUME_STELLAR), COMPONENT_TIDAL);
    sp.seed_id = 0x01000001u;
    let thin = population(sp);
    sp.seed_id = 0x02000005u;
    let thick = population(sp);
    sp.seed_id = 500000u;
    output[0] = vec4f(f32(thin), f32(thick), f32(population(sp)), 0.0);
  `);
  expect(result.slice(0, 3)).toEqual([3, 4, 8]);
});

it('reads dust, gas, diffuse stars and heating at one brick origin and keeps loose stars and gas', () => {
  const march = withCarried(MARCH_WGSL + '\n' + SAMPLE_WGSL, carried);
  expect(march).toContain('fn vt_gas_in_disc(');
  expect(march).toContain('fn star_in_disc(');
  expect(march).toContain('dv_table_light(0u, dv_light_position(0u, p))');
  expect(march).toContain('let q = dv_light_position(s, p)');
  expect(march).toContain('vt_hi_gain(gd.at)');
  expect(march).toContain('dust_point(at + (gd.at - pl), gd.at.z - d)');
  expect(() => new WgslParser().parse(march)).not.toThrow();

  const result = evaluate(`
alias Light = vec3f;
struct System { key: vec4u }
var<private> vt_systems: array<System, 3>;
var<private> vt_tables: array<vec4f, 1>;
const stellar_sys = 2u;
const vt_sys_row = 0u;
const VT_SYS_COMP = 0u;
const VT_PART_GEOM = 0u;
var<private> vt_hint: vec3f;
var<private> vt_hint_dl: vec3f;
${march.match(/^struct (CgGas|CgStars|VtGasDirect|VtGasAndHeights|VtHeights) .*/gm)!.join('\n')}
var<private> brick: CgGas;
fn cg_has(sys: u32) -> bool { return sys == 2u; }
fn cg_read(sys: u32, p: vec3f) -> CgGas { return brick; }
fn cg_texel(sys: u32) -> f32 { return 0.125; }
fn dv_light_in_disc(sys: u32, p: vec3f) -> vec3f { return p; }
fn vt_heights(p: vec3f) -> VtHeights { return VtHeights(vec4f(1.0), 1.0); }
fn vt_sech2(d: f32, h: f32) -> f32 { return 0.0; }
fn vt_expp(d: f32, h: f32) -> f32 { return 0.0; }
${body(march, 'vt_phase_density')}
fn vt_gas_in_disc(sys: u32, p: vec3f, fp: f32) -> VtGasAndHeights {
  return VtGasAndHeights(VtGasDirect(vec4f(p, 1.0), 0.0, p.z, p.x, p.y, 0.0, 0.0, 0.0, p), vt_heights(p));
}
fn star_in_disc(p: vec3f, fp: f32, world: vec3f) -> Light { return p; }
fn bulge_density(p: vec3f, fp: f32, h: f32) -> f32 { return 0.0; }
fn halo_density(p: vec3f, fp: f32) -> f32 { return 0.0; }
fn spectrum(i: u32) -> Light { return vec3f(f32(i == 2u), f32(i == 5u), f32(i == 7u)); }
fn cg_disc_stars(p: vec3f, fp: f32) -> CgStars { return CgStars(vec3f(p.x, 0., 0.), vec3f(0., p.yz)); }
${carried.match(/^fn cg_births.*$/m)![0]}
${body(carried, 'vt_gas_direct_with_heights')}
${body(carried, 'dv_light_position')}
${body(carried, 'star_local')}`, `
  vt_hint_dl = vec3f(0., 0., 1.);
  vt_tables[0] = vec4f(1.);
  vt_systems[2].key = vec4u(1u, bitcast<u32>(0.25), 0u, 32u);
  let p = vec3f(9., 8., 7.);
  brick = CgGas(1., vec3f(2., 3., 4.), 1., 0., 0., .5);
  let g = vt_gas_direct_with_heights(2u, p, 0.);
  output[0] = vec4f(g.gd.a.xy, g.gd.young, g.gd.dig);
  output[1] = vec4f(star_local(p, 0., p), g.gd.d);
  output[2] = vec4f(dv_light_position(2u, p), g.gd.at.z);
  brick = CgGas(0., p, 0., 2., 3., 0.);
  let mixed = vt_gas_direct_with_heights(2u, p, 0.);
  output[3] = vec4f(star_local(p, 0., p), mixed.gd.looseGlow);
  output[3].x += vt_phase_density(mixed.gd, mixed.hs.h, 0.).z;
`);
  expect(result).toEqual([2, 3, 2, 3, 1, 3, 4, 4, 2, 3, 4, 4, 5, .5, .5, .5]);
});
