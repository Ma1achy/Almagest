import { effectiveSeconds, filmDevice, grainTexture, type FilmId } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import { runNative } from '../../../helpers/native';
import { filmParameters, transfer, type FilmFrame } from '../../../../../src/engine/render/film/parameters';
import { instantParameters } from '../../../../../src/engine/render/film/instant';
import { loadTable, hasTable, stencils, controlOptics, usesLayeredHalation } from '../../../../../src/engine/render/film/halation';
import { FILM_SLOT, INSTANT_SLOT, slotOffset } from '../../../../../src/engine/render/film/layout';
import { edgeSlope } from '../../../../../src/engine/render/film/halation/mc';
import { truncateTaps } from '../../../../../src/engine/render/film/halation/taps';
import type { FilmStageSwitches } from '../../../../../src/engine/render/film/pass.gpu';
import {
  filmFrameFromInstrument,
  filmStockSpecs,
  projectRadianceToFilmLayers,
  type FilmPassRawOutput,
} from '../../../../../src/engine/render/film/record';
import type { AtmosphereConditions, LightBand, LightPointSource } from '../../../../../src/engine/render/camera/capture/input';
import type { FilmTelemetryStats } from '../../../../../src/engine/render/camera/capture/meter';
import type { CameraStageSwitches, InstrumentRecord } from '../../../../../src/engine/render/camera/capture/records';
import { applyTelescopeDiffraction } from '../../../../../src/engine/render/camera/telescope/optics/apply';
import srgbWgsl from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import spreadWgsl from '../../../../../src/engine/render/shaders/spread.wgsl?raw';
import readingWgsl from '../../../../../src/engine/render/camera/meter/light-reading.wgsl?raw';
import meterShader from '../../../../../src/engine/render/film/pass.wgsl?raw';
import projectionShader from '../../../../../src/engine/render/film/shaders/projection.wgsl?raw';
import lensShader from '../../../../../src/engine/render/film/shaders/lens.wgsl?raw';
import numbersWgsl from '../../../../../src/core/math/numbers.wgsl?raw';
import grainShader from '../../../../../src/engine/render/film/shaders/grain.wgsl?raw';
import negativeShader from '../../../../../src/engine/render/film/shaders/negative.wgsl?raw';
import scanShader from '../../../../../src/engine/render/film/shaders/scan.wgsl?raw';
import halationWgsl from '../../../../../src/engine/render/film/halation/pass.wgsl?raw';
import leakWgsl from '../../../../../src/engine/render/film/instant/leak.wgsl?raw';
import instantWgsl from '../../../../../src/engine/render/film/shaders/instant.wgsl?raw';

function runFilmNative(
  code: string,
  buffers: readonly (Uint32Array | Float32Array)[],
  [across, down]: readonly [number, number],
  widthExpr = 'u32(cfg[0].x)',
): Float32Array {
  if (down <= 1) return runNative(code, buffers, across);
  const adapted = code.replace(
    /@compute\s+@workgroup_size\([^)]*\)\s*fn\s+(\w+)\(\s*@builtin\(global_invocation_id\)\s+(\w+)\s*:\s*vec3u\s*\)\s*\{/,
    (_, fnName: string, gidName: string) =>
      `@compute @workgroup_size(1) fn ${fnName}(@builtin(global_invocation_id) _flat_gid: vec3u) {\n  let _w2d = max(1u, ${widthExpr});\n  let ${gidName} = vec3u(_flat_gid.x % _w2d, _flat_gid.x / _w2d, 0u);`,
  );
  return runNative(adapted, buffers, across * down);
}

let cachedGrain: Float32Array | undefined;
function grainData(): Float32Array {
  return cachedGrain ??= grainTexture();
}

function sliceBetween(src: string, from: string, to?: string): string {
  const a = src.indexOf(from);
  if (a < 0) throw new Error(`Missing WGSL marker: ${from}`);
  if (!to) return src.slice(a);
  const b = src.indexOf(to, a + from.length);
  if (b < 0) throw new Error(`Missing WGSL end marker: ${to}`);
  return src.slice(a, b);
}

const commonSizeOnly = sliceBetween(meterShader, 'fn size()', 'fn validFlux');
const commonSizeAndRadiance = sliceBetween(meterShader, 'fn size()', 'fn meterAperture');
const meterHelpers =
  sliceBetween(meterShader, 'fn meterAperture', '// The scene texture is mutable') +
  '\n' +
  sliceBetween(meterShader, 'const METER_FROM', 'var<workgroup> group_bins') +
  '\n' +
  sliceBetween(meterShader, 'fn meter_ev', '@compute @workgroup_size(256)\nfn meter_tiles') +
  '\n' +
  sliceBetween(meterShader, 'fn filter_stops', '@compute @workgroup_size(256)\nfn meter(');

const prefixFns = sliceBetween(projectionShader, 'fn integral', '@compute @workgroup_size(8,8)\nfn project');
const spreadAndBlur = sliceBetween(projectionShader, 'fn spread()', '// Two-scale photographic core');
const lensProfileFns = sliceBetween(lensShader, 'struct LensProfile', 'var<workgroup> lensReach');
const lensPupilFns = sliceBetween(lensShader, 'fn disc(');
const grainHashAndDose = sliceBetween(grainShader, 'fn hash(', '// Grain coordinates');
const grainWhiteNoise = sliceBetween(grainShader, 'fn whiteNoise(', '@compute @workgroup_size(8,8)\nfn grain_field');
const grainDevelop = numbersWgsl + sliceBetween(grainShader, 'fn shoulder(').replace(
  '  if (cfg[1006].w>0.) { noise = dst[idx(p)].rgb; }\n  else { noise = fieldNoise[idx(p)].rgb; }',
  '  noise = fieldNoise[idx(p)].rgb;',
);
const negativeHelpers = sliceBetween(negativeShader, 'fn rnd(', 'var<workgroup> ghostTile');
const negativeBody = sliceBetween(negativeShader, '  let pitch = cfg[0].z;', '  dst[idx(p)] = vec4f(density,returnedLux);')
  .replace(
    `  if (coarse) {
    let local = p-origin;
    let c = local/2;
    let w = vec2f(local%2)*.5;
    let k = u32(c.y*9+c.x);
    optical = mix(mix(ghostTile[k],ghostTile[k+1u],w.x),mix(ghostTile[k+9u],ghostTile[k+10u],w.x),w.y);
  } else {
    optical = pupil(p,f);
  }`,
    '  optical = pupil(p,f);',
  );

const scanTransportFns = sliceBetween(scanShader, 'fn transmission(', '// source: instant film stock data');
const scanCoreFns =
  sliceBetween(scanShader, 'fn gaussian(', 'fn readDyes(') +
  '\n' +
  sliceBetween(scanShader, '// source: ESTIMATE', '@fragment\nfn scan(');

const meterTilesBody = sliceBetween(
  meterShader,
  '      var light = vec3f(0);',
  '      atomicAdd(&group_bins[bin],blockWeight);',
).replace('      if (blockWeight==0u) { continue; }', '      if (blockWeight==0u) { tileOut[u32(by * blocks.x + bx)] = vec4u(0u, 0u, 0u, 0u); return; }');

const meterMainBody = sliceBetween(
  meterShader,
  '    var lit = 0u;',
  '    let newExposure =',
)
  .replace(/state\.measured\.x/g, 'measured')
  .replace(/state\.measured = vec3f\(log_,0\.,0\.\);/g, 'measured = log_;');

const meterStoredEvLine = sliceBetween(meterShader, '    let storedEv =', '    exposure = vec4f(');

const KERNEL_METER_TILES = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> tileOut: array<vec4u>;
const METER_FROM = -24.;
${commonSizeAndRadiance}
@compute @workgroup_size(1)
fn meter_tiles(@builtin(global_invocation_id) gid: vec3u) {
  let sz = size();
  let blocks = vec2i((sz.x + 3) / 4, (sz.y + 3) / 4);
  let bx = i32(gid.x);
  let by = i32(gid.y);
  if (bx >= blocks.x || by >= blocks.y) { return; }
  let scale = min(64.,1048576./f32(blocks.x*blocks.y));
  let first = 4*vec2i(bx, by);
${meterTilesBody}
  let fracWeight = select(0u, u32(round(255.*fract(at)*f32(blockWeight))), bin>0u);
  let squareWeight = select(0u, u32(round(255.*fract(at)*fract(at)*f32(blockWeight))), bin>0u);
  tileOut[u32(by * blocks.x + bx)] = vec4u(bin, fracWeight, blockWeight, 1u + squareWeight);
}
`;

const KERNEL_METER = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> binsIn: array<u32>;
@group(0) @binding(2) var<storage,read> stateIn: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> out: array<vec4f>;
var<private> sh_counts: array<u32,192>;
var<private> exposure: vec4f;
${spreadWgsl}
${readingWgsl}
${meterHelpers}
@compute @workgroup_size(1)
fn meter(@builtin(global_invocation_id) _gid: vec3u) {
  for (var i=0u; i<192u; i++) { sh_counts[i] = binsIn[i]; }
  exposure = stateIn[0];
  var measured = stateIn[1].x;
  let changed = stateIn[1].y > 0.5;
${meterMainBody}
  let drift = (1.0-cfg[2].w)*t*15.04/206265.0*cfg[1].z/cfg[0].z;
${meterStoredEvLine}
  out[0] = vec4f(f, t, storedEv, status);
  out[1] = vec4f(measured, select(0., 1., drift>0.009), 0., 0.);
}
`;

const makePrefixKernel = (flux: boolean) => `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
@compute @workgroup_size(1)
fn prefix_row(@builtin(global_invocation_id) gid: vec3u) {
  let y = i32(gid.x);
  if (y>=size().y) { return; }
  var total = vec4f(0);
  for (var x=0; x<size().x; x++) {
    let i = idx(vec2i(x,y));
    total += ${flux ? 'radiance(vec2i(x,y))' : 'src[i]'};
    dst[i] = total;
  }
}
`;
const KERNEL_PREFIX_FLUX = makePrefixKernel(true);
const KERNEL_PREFIX_ROWS = makePrefixKernel(false);

const KERNEL_PROJECT = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read> rows: array<vec4f>;
@group(0) @binding(4) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
${prefixFns}
@compute @workgroup_size(1)
fn project(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let drift = (1.0-cfg[2].w)*exposure.y*15.04/206265.0*cfg[1].z/cfg[0].z;
  var colour = radiance(p);
  if (drift>0.01) {
    let x = f32(p.x)+0.5;
    colour = chord(x,p.y,0.5*max(1.0,drift))/max(1.0,drift);
  }
  let e = (colour*cfg[1].x+cfg[1].y*vec4f(cfg[15].rgb,0))*falloff(um(p),exposure.x);
  dst[idx(p)] = e;
}
`;

const makeVeilKernel = (axis: 'x' | 'y') => `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
${spreadAndBlur}
@compute @workgroup_size(1)
fn veil_${axis}(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let axis = vec2i(${axis === 'x' ? '1,0' : '0,1'});
  let sigma = 3.0333*spread();
  let variance = max(sigma*sigma,vec3f(.012));
  let r = min(96,i32(ceil(3.4*max(max(sigma.x,sigma.y),sigma.z))));
  let along = dot(p,axis);
  let extent = dot(size(),axis);
  var acc = vec3f(0);
  var norm = vec3f(0);
  if (along>=r && along+r<extent) {
    for (var i= -r; i<=r; i++) {
      let w = exp(-.5*f32(i*i)/variance);
      acc += src[idx(p+i*axis)].rgb*w;
      norm += w;
    }
  } else {
    let period = 2*size();
    for (var i= -r; i<=r; i++) {
      let w = exp(-.5*f32(i*i)/variance);
      let s = p + i * axis;
      let q = vec2i(((s.x % period.x) + period.x) % period.x, ((s.y % period.y) + period.y) % period.y);
      acc += src[idx(min(q,period-1-q))].rgb*w;
      norm += w;
    }
  }
  dst[idx(p)] = vec4f(acc/norm,1);
}
`;
const KERNEL_VEIL_X = makeVeilKernel('x');
const KERNEL_VEIL_Y = makeVeilKernel('y');

const makeMassKernel = (axis: 'x' | 'y') => `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
${spreadAndBlur}
${lensProfileFns}
@compute @workgroup_size(1)
fn mass_${axis}(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let axis = vec2i(${axis === 'x' ? '1,0' : '0,1'});
  let a = profile(p,axis,spread());
  let r = reach_of(a);
  var sum = vec3f(0);
  for (var i= -r; i<=r; i++) {
    let q = p+i*axis;
    if (any(q<vec2i(0)) || any(q>=size())) { continue; }
    sum += lens_weight(a,i);
  }
  let v = src[idx(p)];
  dst[idx(p)] = vec4f(v.rgb/sum,v.w);
}
`;
const KERNEL_MASS_X = makeMassKernel('x');
const KERNEL_MASS_Y = makeMassKernel('y');

const makeLensKernel = (axis: 'x' | 'y') => `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
${spreadAndBlur}
${lensProfileFns}
@compute @workgroup_size(1)
fn lens_${axis}(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let axis = vec2i(${axis === 'x' ? '1,0' : '0,1'});
  let sigma = spread();
  let bound = lens_radius(p-96*axis,p+96*axis,axis,sigma);
  var sum = vec3f(0);
  for (var i= -bound; i<=bound; i++) {
    let q = p+i*axis;
    if (any(q<vec2i(0)) || any(q>=size())) { continue; }
    let b = profile(q,axis,sigma);
    if (abs(i)>reach_of(b)) { continue; }
    sum += src[idx(q)].rgb*lens_weight(b,-i);
  }
  dst[idx(p)] = vec4f(sum,src[idx(p)].w);
}
`;
const KERNEL_LENS_X = makeLensKernel('x');
const KERNEL_LENS_Y = makeLensKernel('y');

const KERNEL_MIX_VEIL = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> baseImg: array<vec4f>;
@group(0) @binding(3) var<storage,read> exposure: vec4f;
@group(0) @binding(4) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
@compute @workgroup_size(1)
fn mix_veil(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let ratio = cfg[3].x/exposure.x;
  let slope = cfg[467].w*48.*ratio*ratio/cfg[0].w;
  let core = src[idx(p)].rgb;
  var fan = core;
  if (slope!=0.) {
    let tail = um(p)/cfg[0].z*slope;
    let first = p+vec2i(floor(-tail/(1.+slope)));
    let lo = max(vec2i(0),select(first,vec2i(0),p==vec2i(0)));
    let hi = min(size()-1,select(first+1,size()-1,p==size()-1));
    fan = vec3f(0);
    for (var y=lo.y; y<=hi.y; y++) {
      for (var x=lo.x; x<=hi.x; x++) {
        let q = vec2i(x,y);
        let delta = vec2f(q-p)+um(q)/cfg[0].z*slope;
        let w = max(vec2f(0),1.-abs(clamp(delta,-vec2f(p),vec2f(size()-1-p))));
        fan += src[idx(q)].rgb*w.x*w.y;
      }
    }
  }
  let base = baseImg[idx(p)];
  dst[idx(p)] = vec4f(mix(base.rgb,mix(core,fan,.45),.212),base.w);
}
`;

const KERNEL_GRAIN_FIELD = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> grains: array<vec2f>;
@group(0) @binding(2) var<storage,read_write> fieldNoise: array<vec4f>;
${commonSizeOnly}
${grainHashAndDose}
${grainWhiteNoise}
@compute @workgroup_size(1)
fn grain_field(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let radius = i32(cfg[787].x);
  var noise = vec3f(0);
  for (var y= -radius;y<=radius;y++) {
    for (var x= -radius;x<=radius;x++) {
      let r2 = x*x+y*y;
      if (r2>radius*radius) { continue; }
      noise += cfg[788+r2].x*whiteNoise(p+vec2i(x,y));
    }
  }
  fieldNoise[idx(p)] = vec4f(noise,0);
}
`;

const KERNEL_NEGATIVE = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read> rows: array<vec4f>;
@group(0) @binding(4) var<storage,read> grains: array<vec2f>;
@group(0) @binding(5) var<storage,read> middle: array<vec4f>;
@group(0) @binding(6) var<storage,read> slow: array<vec4f>;
@group(0) @binding(7) var<storage,read> fieldNoise: array<vec4f>;
@group(0) @binding(8) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
fn filter_stops() -> f32 { return max(0.,-2.-exposure.w); }
${prefixFns}
${lensPupilFns}
${grainHashAndDose}
${grainDevelop}
${negativeHelpers}
@compute @workgroup_size(1)
fn negative(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let f = exposure.x;
${negativeBody}
  dst[idx(p)] = vec4f(density,returnedLux);
}
`;

const makeScanTransportKernel = (entry: 'dye_x' | 'dye_y' | 'white_x' | 'white_y' | 'scanner_light') => {
  const bodies: Record<typeof entry, string> = {
    dye_x: '@compute @workgroup_size(1)\nfn dye_x(@builtin(global_invocation_id) g: vec3u) { transport(vec2i(g.xy),vec2i(1,0),cfg[1020].x,false); }',
    dye_y: '@compute @workgroup_size(1)\nfn dye_y(@builtin(global_invocation_id) g: vec3u) { transport(vec2i(g.xy),vec2i(0,1),cfg[1020].x,true); }',
    white_x: sliceBetween(scanShader, '@compute @workgroup_size(8,8)\nfn white_x(', '@compute @workgroup_size(8,8)\nfn white_y(').replace('@workgroup_size(8,8)', '@workgroup_size(1)'),
    white_y: sliceBetween(scanShader, '@compute @workgroup_size(8,8)\nfn white_y(', '// #import').replace('@workgroup_size(8,8)', '@workgroup_size(1)'),
    scanner_light: sliceBetween(scanShader, 'fn readDyes(', '// source: ESTIMATE').replace('@workgroup_size(8,8)', '@workgroup_size(1)'),
  };
  return `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dst: array<vec4f>;
${commonSizeAndRadiance}
${sliceBetween(projectionShader, 'fn blur(', '// Two-scale photographic core')}
${scanTransportFns}
${bodies[entry]}
`;
};

const KERNEL_DYE_X = makeScanTransportKernel('dye_x');
const KERNEL_DYE_Y = makeScanTransportKernel('dye_y');
const KERNEL_WHITE_X = makeScanTransportKernel('white_x');
const KERNEL_WHITE_Y = makeScanTransportKernel('white_y');
const KERNEL_SCANNER_LIGHT = makeScanTransportKernel('scanner_light');

const KERNEL_SCAN_BUFFER = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${numbersWgsl}
${srgbWgsl}
${commonSizeAndRadiance}
${grainHashAndDose}
${sliceBetween(negativeShader, 'fn rnd(', 'fn leak(')}
${sliceBetween(scanShader, 'fn transmission(', 'fn transport(')}
${scanCoreFns}
@compute @workgroup_size(1)
fn scan_buffer(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p >= size())) { return; }
  dst[idx(p)] = scan_pixel(vec4f(vec2f(p),0.0,1.0));
}
`;

const halationCommon = `
struct Tap {
  offset: vec4f,
  w0: vec4f, w1: vec4f, w2: vec4f, w3: vec4f,
  s0: vec4f, s1: vec4f, s2: vec4f, s3: vec4f,
}
struct Level {
  size: vec2i,
  stride: i32,
  count: i32,
  fineSize: vec2i,
  fineStride: i32,
  last: i32,
  field: vec4f,
}
fn mulTap(tap: Tap, f: f32, v: vec4f) -> vec4f {
  let c0 = tap.s0 + (tap.w0 - tap.s0) * f;
  let c1 = tap.s1 + (tap.w1 - tap.s1) * f;
  let c2 = tap.s2 + (tap.w2 - tap.s2) * f;
  let c3 = tap.s3 + (tap.w3 - tap.s3) * f;
  return c0 * v.x + c1 * v.y + c2 * v.z + c3 * v.w;
}
`;
const halationGeomFns = sliceBetween(halationWgsl, 'fn boundary(', 'const CHUNK=16;')
  .replace('if(any(extent<vec2i(12))) { t=t%period; }', 'if(any(extent<vec2i(12))) { t=vec2i(t.x%period.x, t.y%period.y); }')
  .replace('let q=boundary(p,(grid.size+1)/2);', 'let q=boundary(p,vec2i((grid.size.x+1)/2,(grid.size.y+1)/2));')
  .replace('let q=p/2;\n  let d=2*(p%2)-1;', 'let q=vec2i(p.x/2,p.y/2);\n  let d=vec2i(2*(p.x%2)-1,2*(p.y%2)-1);');
const halationApertureFn = sliceBetween(halationWgsl, 'fn aperture(', '@compute @workgroup_size(8,8)\nfn convolve(');

const KERNEL_HALATION_REDUCE = `
${halationCommon}
@group(0) @binding(0) var<uniform> grid: Level;
@group(0) @binding(1) var<storage,read> inputField: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> outputField: array<vec4f>;
${sliceBetween(halationWgsl, 'fn fine(', 'fn boundary(').replace('@workgroup_size(8,8)', '@workgroup_size(1)')}
`;

const KERNEL_HALATION_CONVOLVE = `
${halationCommon}
@group(0) @binding(0) var<uniform> grid: Level;
@group(0) @binding(1) var<storage,read> inputField: array<vec4f>;
@group(0) @binding(2) var<storage,read> kernel: array<Tap>;
@group(0) @binding(3) var<uniform> meter: vec4f;
@group(0) @binding(4) var<storage,read> coarse: array<vec4f>;
@group(0) @binding(5) var<storage,read_write> outputField: array<vec4f>;
${halationGeomFns}
${halationApertureFn}
@compute @workgroup_size(1)
fn convolve(@builtin(global_invocation_id) gid:vec3u) {
  let p=vec2i(gid.xy);
  if(any(p>=grid.size)) { return; }
  let f=aperture(11.,1.8);
  var sum=vec4f(0);
  for(var i=0;i<grid.count;i++) {
    let tap=kernel[i];
    let d=vec2i(tap.offset.xy);
    sum+=mulTap(tap,f,four(p,d)+four(p,d.yx));
  }
  if(grid.last==0) {
    let n=neighbours(p);
    sum+=tent(coarse[n.x],coarse[n.y],coarse[n.z],coarse[n.w]);
  }
  outputField[p.y*grid.stride+p.x]=sum;
}
`;

const KERNEL_HALATION_LAYERS = `
${halationCommon}
@group(0) @binding(0) var<uniform> grid: Level;
@group(0) @binding(1) var<storage,read> inputField: array<vec4f>;
@group(0) @binding(2) var<storage,read> kernel: array<Tap>;
@group(0) @binding(3) var<uniform> meter: vec4f;
@group(0) @binding(4) var<storage,read> coarse: array<vec4f>;
@group(0) @binding(5) var<storage,read> parentMid: array<vec4f>;
@group(0) @binding(6) var<storage,read> parentSlow: array<vec4f>;
@group(0) @binding(7) var<storage,read_write> outputPacked: array<vec4f>;
${halationGeomFns}
${halationApertureFn}
@compute @workgroup_size(1)
fn convolveLayers(@builtin(global_invocation_id) gid:vec3u) {
  let p=vec2i(gid.xy);
  if(any(p>=grid.size)) { return; }
  let f=aperture(8.,1.4);
  let displacement=(vec2f(p)+.5-.5*grid.field.yz)*grid.field.x;
  let fraction=min(1.,dot(displacement,displacement));
  var fast=vec4f(0);
  var mid=vec4f(0);
  var slow=vec4f(0);
  let strideCount = 2 * grid.count;
  for(var i=0;i<grid.count;i++) {
    let d=vec2i(kernel[2*i].offset.xy);
    let value=four(p,d)+four(p,d.yx);
    fast+=mix(mulTap(kernel[2*i],f,value),mulTap(kernel[2*i+1],f,value),fraction);
    mid+=mix(mulTap(kernel[strideCount+2*i],f,value),mulTap(kernel[strideCount+2*i+1],f,value),fraction);
    slow+=mix(mulTap(kernel[2*strideCount+2*i],f,value),mulTap(kernel[2*strideCount+2*i+1],f,value),fraction);
  }
  if(grid.last==0) {
    let n=neighbours(p);
    fast+=tent(coarse[n.x],coarse[n.y],coarse[n.z],coarse[n.w]);
    mid+=tent(parentMid[n.x],parentMid[n.y],parentMid[n.z],parentMid[n.w]);
    slow+=tent(parentSlow[n.x],parentSlow[n.y],parentSlow[n.z],parentSlow[n.w]);
  }
  let plane = grid.size.y * grid.stride;
  let index = p.y * grid.stride + p.x;
  outputPacked[index] = fast;
  outputPacked[plane + index] = mid;
  outputPacked[2 * plane + index] = slow;
}
`;

function adaptInstantWgsl(body: string): string {
  return body
    .replace(/\bstep\(/g, 'wgsl_step(')
    .replace(/\bdistance\(/g, 'wgsl_dist(')
    .replace('a*atan(t/max(a,1e-6))', 'a*atan2(t,max(a,1e-6))');
}

const instantHelpers = adaptInstantWgsl(sliceBetween(instantWgsl, 'fn size()', '@compute @workgroup_size(8,8)\nfn spread('));
const instantFinishAndNotch = adaptInstantWgsl(sliceBetween(instantWgsl, 'fn finish(', '@compute @workgroup_size(8,8)\nfn sheet('));
const instantNativeBuiltins = `
fn wgsl_step(e: f32, x: f32) -> f32 { return select(0.0, 1.0, x >= e); }
fn wgsl_dist(a: vec2f, b: vec2f) -> f32 { return length(a - b); }
`;

const KERNEL_INSTANT_SPREAD = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> ip: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${instantNativeBuiltins}
${instantHelpers}
${adaptInstantWgsl(sliceBetween(instantWgsl, '@compute @workgroup_size(8,8)\nfn spread(', 'fn finish('))
  .replace('@workgroup_size(8,8)', '@workgroup_size(1)')
  .replace('var d = dst[i].rgb;', 'var d = src[i].rgb;')
  .replace('dst[i] = vec4f(d,dst[i].w);', 'dst[i] = vec4f(d,src[i].w);')}
`;

const KERNEL_INSTANT_SHEET = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> ip: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${instantNativeBuiltins}
${instantHelpers}
${instantFinishAndNotch}
${adaptInstantWgsl(sliceBetween(instantWgsl, '@compute @workgroup_size(8,8)\nfn sheet(', '@compute @workgroup_size(8,8)\nfn print('))
  .replace('@workgroup_size(8,8)', '@workgroup_size(1)')}
`;

const KERNEL_INSTANT_PRINT = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> ip: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> dst: array<vec4f>;
${instantNativeBuiltins}
${instantHelpers}
${instantFinishAndNotch}
${adaptInstantWgsl(sliceBetween(instantWgsl, '@compute @workgroup_size(8,8)\nfn print('))
  .replace('@workgroup_size(8,8)', '@workgroup_size(1)')}
`;

const KERNEL_LEAK_AMBIENT = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> ambient: vec4f;
${sliceBetween(leakWgsl, 'fn size()', 'fn mixHash(')}
@compute @workgroup_size(1)
fn leak_ambient(@builtin(global_invocation_id) _gid: vec3u) {
  var acc = 0.0;
  let n = size().x*size().y;
  for (var i=0; i<n; i++) {
    let e = src[idx(vec2i(i%size().x,i/size().x))].rgb;
    acc += select(0.0,dot(e,vec3f(1.0/3.0)),all(e==e) && all(e<vec3f(1e30)));
  }
  ambient = vec4f(acc/f32(max(n,1)),0,0,0);
}
`;

const KERNEL_LEAK = `
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read> exposure: vec4f;
@group(0) @binding(3) var<storage,read> ip: array<vec4f>;
@group(0) @binding(4) var<storage,read> ambient: vec4f;
@group(0) @binding(5) var<storage,read_write> dst: array<vec4f>;
${sliceBetween(leakWgsl, 'fn size()', 'var<workgroup> sums:')}
${sliceBetween(leakWgsl, 'fn glyph(')
  .replace('@workgroup_size(8,8)', '@workgroup_size(1)')
  .replace('if (!present) { return; }', 'if (!present) { dst[idx(p)] = src[idx(p)]; return; }')
  .replace('let e = dst[idx(p)];', 'let e = src[idx(p)];')}
`;

export function closeFilmWorkers(): void {
  // Native execution uses no persistent worker threads.
}

export interface FilmRunOptions {
  readonly halation?: boolean;
  readonly lensBlur?: boolean;
  readonly grain?: boolean;
  readonly leaks?: boolean;
  readonly instantSpread?: boolean;
  readonly frames?: number;
  readonly skipFlatMatrix?: boolean;
  readonly workers?: number;
  readonly priorScenes?: readonly { readonly rgba: Float32Array; readonly blendAlpha: number }[];
}

export interface FilmRunResult {
  readonly width: number;
  readonly height: number;
  readonly stride: number;
  readonly rgba: Uint8Array;
  readonly srgbFloat: Float32Array;
  readonly density: Float32Array;
  readonly exposure: readonly [fNumber: number, seconds: number, ev: number, status: number];
  readonly params: Float32Array;
}

export async function ensureFilmTable(id: FilmId): Promise<void> {
  const { stock, reflection } = filmDevice(id);
  if (!reflection && !hasTable(stock.id)) {
    await loadTable(stock.id);
  }
}

export async function runFilmWgsl(
  sceneRgba: Float32Array,
  width: number,
  height: number,
  frame: FilmFrame,
  options: FilmRunOptions = {},
): Promise<FilmRunResult> {
  const {
    halation: halationOn = true,
    lensBlur = true,
    grain: grainOn = true,
    leaks = true,
    instantSpread = true,
    frames = 1,
    skipFlatMatrix = false,
    priorScenes = [],
  } = options;

  const { stock, reflection, print: paper } = filmDevice(frame.id);
  if (!reflection && halationOn && !hasTable(stock.id)) {
    await loadTable(stock.id);
  }

  const stride = Math.ceil(width / 16) * 16;
  const planeFloats = stride * height * 4;
  const sceneInput = new Float32Array(planeFloats);
  for (let y = 0; y < height; y++) {
    sceneInput.set(sceneRgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride * 4);
  }

  const params = filmParameters(frame, width, height);
  const printParams = instantParameters(frame);
  const scannerFlare = controlOptics(stock) && !paper;
  const layered = usesLayeredHalation(stock) && halationOn;
  params[slotOffset(FILM_SLOT.pipelineFlags, 2)] = Number(!!frame.lineNm);
  params[slotOffset(FILM_SLOT.pipelineFlags, 3)] = 0;
  if (scannerFlare) params[slotOffset(FILM_SLOT.pipelineFlags, 1)] = 0.003;
  if (layered) params[slotOffset(FILM_SLOT.pipelineFlags, 0)] = 1;

  interface LevelCpu {
    width: number;
    height: number;
    stride: number;
    info: Uint32Array;
    taps: Float32Array;
    field: Float32Array;
    result: Float32Array[];
  }

  let a: Float32Array = new Float32Array(planeFloats);
  let b: Float32Array = new Float32Array(planeFloats);
  let rows: Float32Array = new Float32Array(planeFloats);
  let fieldNoise: Float32Array = new Float32Array(planeFloats);
  let extra: Float32Array[] = layered ? [new Float32Array(planeFloats), new Float32Array(planeFloats)] : [];
  let exposure: Float32Array = new Float32Array(4);
  let measuredLog = 0;
  const grain = grainData();
  const levels: LevelCpu[] = [];

  if (!reflection && halationOn) {
    const resultTargets = layered ? [b, ...extra] : [b];
    const fieldDependent = resultTargets.length === 3;
    const exact = resultTargets.map((_, speed) =>
      stencils(stock, params[2]!, frame.spectra, frame.lineNm, speed, fieldDependent, frame.halation),
    );
    const record = fieldDependent ? 72 : 36;
    const kept = exact[0]!.levels.map((_, i) => truncateTaps(exact.map(p => p.levels[i]!), record));
    const plans = exact.map(p => ({ flat: p.flat, levels: kept.map((r, i) => r[exact.indexOf(p)] ?? p.levels[i]!) }));
    params.set(plans[0]!.flat, slotOffset(FILM_SLOT.halationFlatStart));
    let lw = width;
    let lh = height;
    plans[0]!.levels.forEach((values, i) => {
      const lStride = i ? lw : stride;
      const infoBuf = new ArrayBuffer(48);
      const infoI32 = new Int32Array(infoBuf, 0, 8);
      const infoF32 = new Float32Array(infoBuf, 32, 4);
      const prev = levels[i - 1];
      infoI32.set([
        lw,
        lh,
        lStride,
        values.length / record,
        prev?.width ?? 0,
        prev?.height ?? 0,
        prev?.stride ?? 0,
        Number(i === plans[0]!.levels.length - 1),
      ]);
      const scale = fieldDependent ? (params[2]! * 2 ** i) / (edgeSlope * params[6]!) : 0;
      infoF32.set([scale, width / 2 ** i, height / 2 ** i, 0]);
      const taps = new Float32Array(Math.max(36, values.length * plans.length));
      plans.forEach((plan, speed) => {
        const row = plan.levels[i]!;
        if (row.length) taps.set(row, speed * row.length);
      });
      const field = new Float32Array(lStride * lh * 4);
      const result = resultTargets.map(() => new Float32Array(lStride * lh * 4));
      levels.push({ width: lw, height: lh, stride: lStride, info: new Uint32Array(infoBuf), taps, field, result });
      lw = Math.ceil(lw / 2);
      lh = Math.ceil(lh / 2);
    });
  } else if (!reflection && !skipFlatMatrix) {
    params.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], slotOffset(FILM_SLOT.halationFlatStart));
  }

  const runMeter = (inputPlane: Float32Array): boolean => {
    const blocksX = Math.ceil(width / 4);
    const blocksY = Math.ceil(height / 4);
    const bins = new Uint32Array(192);
    if (params[slotOffset(FILM_SLOT.exposure, 2)]! > 0) {
      const tileOut = new Uint32Array(blocksX * blocksY * 4);
      const rawTiles = runFilmNative(
        KERNEL_METER_TILES,
        [params, inputPlane, tileOut],
        [blocksX, blocksY],
        'u32((i32(cfg[0].x) + 3) / 4)',
      );
      const u32 = new Uint32Array(rawTiles.buffer, rawTiles.byteOffset, rawTiles.byteLength / 4);
      for (let i = 0; i < blocksX * blocksY; i++) {
        if (!u32[i * 4 + 3]) continue;
        const bin = u32[i * 4]!;
        const fracWeight = u32[i * 4 + 1]!;
        const blockWeight = u32[i * 4 + 2]!;
        bins[bin] = (bins[bin]! + blockWeight) >>> 0;
        if (bin > 0) {
          bins[64 + bin] = (bins[64 + bin]! + fracWeight) >>> 0;
          bins[128 + bin] = (bins[128 + bin]! + u32[i * 4 + 3]! - 1) >>> 0;
        }
      }
    }
    const stateIn = new Float32Array(8);
    stateIn.set(exposure, 0);
    stateIn[4] = measuredLog;
    stateIn[5] = 1;
    const meterOut = runFilmNative(KERNEL_METER, [params, bins, stateIn, new Float32Array(8)], [1, 1]);
    exposure = meterOut.slice(0, 4);
    measuredLog = meterOut[4]!;
    return meterOut[5]! > 0.5;
  };

  for (const prior of priorScenes) {
    const priorInput = new Float32Array(planeFloats);
    for (let y = 0; y < height; y++) {
      priorInput.set(prior.rgba.subarray(y * width * 4, (y + 1) * width * 4), y * stride * 4);
    }
    params[470 * 4 + 1] = prior.blendAlpha;
    runMeter(priorInput);
  }
  if (priorScenes.length) {
    params[470 * 4 + 1] = priorScenes.at(-1)!.blendAlpha;
  }

  const zeroPlane = () => new Float32Array(planeFloats);

  for (let iter = 0; iter < frames; iter++) {
    const needDriftPrefix = runMeter(sceneInput);
    if (!frame.tracking && !frame.still && needDriftPrefix) {
      rows = runFilmNative(KERNEL_PREFIX_FLUX, [params, sceneInput, zeroPlane()], [height, 1]);
    }
    const projected = runFilmNative(KERNEL_PROJECT, [params, sceneInput, exposure, rows, zeroPlane()], [width, height]);
    if (reflection || !halationOn) {
      b = projected;
    } else {
      a = projected;
      levels[0]!.field = a;
      for (let i = 1; i < levels.length; i++) {
        const l = levels[i]!;
        const prev = levels[i - 1]!;
        l.field = runFilmNative(
          KERNEL_HALATION_REDUCE,
          [l.info, prev.field, new Float32Array(l.stride * l.height * 4)],
          [l.width, l.height],
          'u32(grid.size.x)',
        );
      }
      for (let i = levels.length - 1; i >= 0; i--) {
        const l = levels[i]!;
        const parent = levels[i + 1]?.result;
        if (l.result.length === 3) {
          const planeLen = l.stride * l.height * 4;
          const packed = runFilmNative(
            KERNEL_HALATION_LAYERS,
            [
              l.info,
              l.field,
              l.taps,
              exposure,
              parent?.[0] ?? l.field,
              parent?.[1] ?? l.field,
              parent?.[2] ?? l.field,
              new Float32Array(planeLen * 3),
            ],
            [l.width, l.height],
            'u32(grid.size.x)',
          );
          l.result = [
            packed.slice(0, planeLen),
            packed.slice(planeLen, planeLen * 2),
            packed.slice(planeLen * 2, planeLen * 3),
          ];
        } else {
          l.result = [
            runFilmNative(
              KERNEL_HALATION_CONVOLVE,
              [
                l.info,
                l.field,
                l.taps,
                exposure,
                parent?.[0] ?? l.field,
                new Float32Array(l.stride * l.height * 4),
              ],
              [l.width, l.height],
              'u32(grid.size.x)',
            ),
          ];
        }
      }
      b = levels[0]!.result[0]!;
      if (layered) extra = [levels[0]!.result[1]!, levels[0]!.result[2]!];
    }

    if (lensBlur) {
      const runLens = (image: Float32Array): Float32Array => {
        const vx = runFilmNative(KERNEL_VEIL_X, [params, image, exposure, zeroPlane()], [width, height]);
        const mx = runFilmNative(KERNEL_MASS_X, [params, image, exposure, zeroPlane()], [width, height]);
        const lx = runFilmNative(KERNEL_LENS_X, [params, mx, exposure, zeroPlane()], [width, height]);
        const my = runFilmNative(KERNEL_MASS_Y, [params, lx, exposure, zeroPlane()], [width, height]);
        const ly = runFilmNative(KERNEL_LENS_Y, [params, my, exposure, zeroPlane()], [width, height]);
        const vy = runFilmNative(KERNEL_VEIL_Y, [params, vx, exposure, zeroPlane()], [width, height]);
        return runFilmNative(KERNEL_MIX_VEIL, [params, vy, ly, exposure, zeroPlane()], [width, height]);
      };
      b = runLens(b);
      if (layered) {
        extra = [runLens(extra[0]!), runLens(extra[1]!)];
      }
    }

    rows = runFilmNative(KERNEL_PREFIX_ROWS, [params, b, zeroPlane()], [height, 1]);
    if (leaks && printParams[0]) {
      const amb = runFilmNative(KERNEL_LEAK_AMBIENT, [params, b, new Float32Array(4)], [1, 1]);
      b = runFilmNative(KERNEL_LEAK, [params, b, exposure, printParams, amb, zeroPlane()], [width, height]);
    }

    if (grainOn) {
      fieldNoise = runFilmNative(KERNEL_GRAIN_FIELD, [params, grain, zeroPlane()], [width, height]);
    } else {
      fieldNoise = zeroPlane();
    }

    a = runFilmNative(
      KERNEL_NEGATIVE,
      [params, b, exposure, rows, grain, extra[0] ?? b, extra[1] ?? b, fieldNoise, zeroPlane()],
      [width, height],
    );
  }

  const densityOut = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    densityOut.set(a.subarray(y * stride * 4, y * stride * 4 + width * 4), y * width * 4);
  }

  const reflectionFlag = params[slotOffset(FILM_SLOT.flags, 0)]!;
  const sheetFlag = printParams[slotOffset(INSTANT_SLOT.sheetFlags, 0)]!;
  const printFlag = printParams[slotOffset(INSTANT_SLOT.controls, 2)]!;
  const spreadFlag = printParams[slotOffset(INSTANT_SLOT.gateHalfUm, 3)]!;

  if (instantSpread && spreadFlag) {
    a = runFilmNative(KERNEL_INSTANT_SPREAD, [params, a, printParams, zeroPlane()], [width, height]);
  }
  if (reflectionFlag) {
    b = runFilmNative(KERNEL_DYE_X, [params, a, zeroPlane()], [width, height]);
    a = runFilmNative(KERNEL_DYE_Y, [params, b, zeroPlane()], [width, height]);
    b = runFilmNative(KERNEL_WHITE_X, [params, a, zeroPlane()], [width, height]);
    a = runFilmNative(KERNEL_WHITE_Y, [params, b, zeroPlane()], [width, height]);
    if (instantSpread && printFlag) {
      b = runFilmNative(KERNEL_INSTANT_PRINT, [params, a, printParams, zeroPlane()], [width, height]);
    }
  } else if (instantSpread && sheetFlag) {
    b = runFilmNative(KERNEL_INSTANT_SHEET, [params, a, printParams, zeroPlane()], [width, height]);
  }
  if (scannerFlare) {
    b = runFilmNative(KERNEL_SCANNER_LIGHT, [params, a, zeroPlane()], [width, height]);
  }

  const scanSrc = scannerFlare || (reflectionFlag && printFlag) || sheetFlag ? b : a;
  const scanDst = runFilmNative(KERNEL_SCAN_BUFFER, [params, scanSrc, exposure, zeroPlane()], [width, height]);

  const srgbFloat = new Float32Array(width * height * 4);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const si = (y * stride + x) * 4;
      const di = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) {
        const v = scanDst[si + c]!;
        srgbFloat[di + c] = v;
        rgba[di + c] = Math.max(0, Math.min(255, Math.round(v * 255)));
      }
    }
  }

  return {
    width,
    height,
    stride,
    rgba,
    srgbFloat,
    density: densityOut,
    exposure: [exposure[0]!, exposure[1]!, exposure[2]!, exposure[3]!],
    params,
  };
}

export async function filmWgslRunner(
  sceneRgba: Float32Array,
  width: number,
  height: number,
  frame: FilmFrame,
  stages: FilmStageSwitches,
): Promise<FilmPassRawOutput> {
  const result = await runFilmWgsl(sceneRgba, width, height, frame, {
    halation: stages.halation !== false,
    lensBlur: stages.lens !== false,
    grain: stages.grain !== false,
    leaks: stages.leaks !== false,
  });
  return {
    width: result.width,
    height: result.height,
    rgba: result.rgba,
    srgbFloat: result.srgbFloat,
    exposure: result.exposure,
  };
}

export interface FilmInstrumentWgslResult {
  readonly width: number;
  readonly height: number;
  readonly rgb: Uint8Array;
  readonly exposure: readonly [fNumber: number, seconds: number, ev: number, status: number];
  readonly stats: FilmTelemetryStats;
}

export async function runFilmInstrumentWgsl(
  input: {
    readonly width: number;
    readonly height: number;
    readonly bands: readonly LightBand[];
    readonly radiance: Float32Array;
    readonly pixelScaleArcsec?: number;
    readonly points?: readonly LightPointSource[];
    readonly atmosphere?: AtmosphereConditions;
    readonly seed?: number;
  },
  instrument: InstrumentRecord,
  stages: CameraStageSwitches = {},
  filmOverrides: Partial<FilmRunOptions> = {},
): Promise<FilmInstrumentWgslResult> {
  const medium = instrument.medium;
  const stockId: FilmId = medium.kind === 'film' ? medium.stockId : 'portra';
  const bandCount = input.bands.length;
  const pixelCount = input.width * input.height;
  let radiance: Float32Array = new Float32Array(input.radiance);
  const pxScale = input.pixelScaleArcsec ?? 1.0;
  const pxSr = (pxScale * Math.PI / 648000) ** 2;
  for (const pt of input.points ?? []) {
    const ix = Math.round(pt.xPx), iy = Math.round(pt.yPx);
    if (ix < 0 || ix >= input.width || iy < 0 || iy >= input.height) continue;
    for (let b = 0; b < bandCount; b++) {
      radiance[(iy * input.width + ix) * bandCount + b]! += (pt.fluxByBand[b] ?? pt.fluxByBand[0] ?? 0) / pxSr;
    }
  }
  const atmo = stages.air === false ? undefined : input.atmosphere;
  if (atmo) {
    const cloudPass = Math.max(0, Math.min(1, atmo.cloudTransmission ?? 1));
    const dustTau = Math.max(0, atmo.dustOpticalDepth ?? 0);
    const mass = Math.max(1, atmo.airMass);
    for (let b = 0; b < bandCount; b++) {
      const extPass = Math.pow(10, -0.4 * (atmo.extinctionMagPerAirMass?.[b] ?? 0) * mass);
      const dustPass = Math.exp(-dustTau * mass * Math.pow(input.bands[b]!.wavelengthUm / 0.55, -0.8));
      const totalPass = cloudPass * extPass * dustPass;
      const skyAdd = atmo.skyRadianceByBand?.[b] ?? 0;
      for (let i = 0; i < pixelCount; i++) {
        radiance[i * bandCount + b] = radiance[i * bandCount + b]! * totalPass + skyAdd;
      }
    }
  }
  if (stages.lensAndStars !== false && instrument.pupil) {
    radiance = applyTelescopeDiffraction(radiance, input.width, input.height, input.bands, pxScale, instrument.pupil, atmo).radiance;
  }
  const projected = projectRadianceToFilmLayers(radiance, input.width, input.height, input.bands, stockId);
  const frame = filmFrameFromInstrument(instrument, {
    cdPerUnit: projected.cdPerUnit,
    skyCd: projected.skyCd,
    seed: input.seed ?? 1,
  });
  const freezeNoise = instrument.exposure.freezeNoise ?? false;
  const raw = await runFilmWgsl(projected.rgba, input.width, input.height, frame, {
    halation: stages.medium !== false,
    lensBlur: stages.lensAndStars !== false,
    grain: stages.medium !== false && !freezeNoise,
    leaks: stages.medium !== false,
    ...filmOverrides,
  });
  const rgb = new Uint8Array(input.width * input.height * 3);
  for (let i = 0; i < input.width * input.height; i++) {
    rgb[i * 3] = raw.rgba[i * 4]!;
    rgb[i * 3 + 1] = raw.rgba[i * 4 + 1]!;
    rgb[i * 3 + 2] = raw.rgba[i * 4 + 2]!;
  }
  const specs = filmStockSpecs(stockId);
  const { stock, reflection } = filmDevice(stockId);
  const [fNumber, seconds, , status] = raw.exposure;
  const effectiveS = effectiveSeconds(stock, Math.max(1e-6, seconds || instrument.exposure.exposureS));
  const instantValues = reflection
    ? transfer(medium.kind === 'film' ? medium.temperatureC : 21, medium.kind === 'film' ? medium.developmentMin : undefined, stockId)
    : [1, 1, 1, 0];
  return {
    width: raw.width,
    height: raw.height,
    rgb,
    exposure: raw.exposure,
    stats: {
      stockId,
      effectiveSeconds: effectiveS,
      halationRadiusUm: specs.halationRadiusUm,
      halationStrength: specs.halationStrength,
      veilMeanOd: instantValues[3]!,
      dyeFraction: [instantValues[0]!, instantValues[1]!, instantValues[2]!],
      meteredFNumber: fNumber,
      meteredSeconds: seconds,
      meteredStatus: status,
    },
  };
}
