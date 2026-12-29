// Benchmark-only specialization of the resolved display march at 5063e93a.
// The host binds the existing three groups, plus the previous camera and
// one read/write buffer. No shader in the application imports this module.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const reconstruction = readFileSync(resolve(here, 'resolve.wgsl'), 'utf8');
const recurrent = readFileSync(resolve(here, 'temporal.wgsl'), 'utf8');
const modes = ['mono', 'split', 'adapt', 'stride', 'dense', 'thin', 'anchor'];

// Resource offsets are in f32 words. The counters occupy the first 16 bytes.
// Check the device limit before allocation, especially on larger canvases.
export function plan(width, height, mode) {
  if (!modes.includes(mode)) throw new Error('Unknown trial ' + mode);
  if (![width, height].every(v => Number.isSafeInteger(v) && v > 0)) {
    throw new Error('Expected positive integer march grid dimensions');
  }
  const side = mode === 'thin' ? 8 : 4;
  const area = s => Math.ceil(width / s) * Math.ceil(height / s);
  const groups = (s, x, y) => [Math.ceil(width / (s * x)), Math.ceil(height / (s * y))];
  return {
    rays: area(side),
    guides: area(2),
    bytes: 16 + 4 * (16 * area(1) + 20 * area(2) + 20 * area(side)),
    guide12: groups(2, 8, 8),
    main: groups(side, 16, 2),
    resolve11: groups(1, 8, 8),
  };
}

function tileHeight(denominator) {
  if (![32, 64].includes(denominator)) throw new Error('Expected 32 or 64');
  return denominator / 8;
}

// The first 16 bytes are counters. Each reduced texel owns two generations
// of output + state (2 x 8 floats), two guides (2 x 5) and eight knots.
// Each sparse tile owns one 16-float record, including partial edge tiles.
export function temporalPlan(width, height, denominator) {
  const rowsPerTile = tileHeight(denominator);
  if (![width, height].every(v => Number.isSafeInteger(v) && v > 0)) {
    throw new Error('Expected positive integer march grid dimensions');
  }
  const groups = (x, y) => [Math.ceil(width / x), Math.ceil(height / y)];
  const [columns, rows] = groups(8, rowsPerTile);
  const guides = Math.ceil(width / 2) * Math.ceil(height / 2);
  const rays = columns * rows;
  return {
    guides, rays, bytes: 16 + 136 * guides + 64 * rays,
    guide12: groups(16, 16),
    main: groups(128, 2 * rowsPerTile),
    resolve11: groups(16, 16),
    kernel14: groups(8, 8),
  };
}

function replaceOnce(code, before, after) {
  if (!code.includes(before) || code.indexOf(before) !== code.lastIndexOf(before)) {
    throw new Error('Expected one march fragment matching ' + before);
  }
  return code.replace(before, () => after);
}

export function shader(source, name) {
  if (!modes.includes(name)) throw new Error('Unknown trial ' + name);
  return specialize(source, name, reconstruction);
}

// Supply a trained WGSL fragment explicitly. No checkpoint or weights ship
// in the application. The fragment reads f0..f3 and writes both state vectors.
export function temporalShader(source, denominator, network) {
  if (!network?.trim()) throw new Error('Expected a recurrent kernel');
  return specialize(source, 'thin', replaceOnce(recurrent, '/*NET*/', network), tileHeight(denominator));
}

// Dense columns own every extinction crossing. Only the light integral
// over optical depth gets interleaved. The source projection must be
// specialized with compactSources in the same preview.
export function columnPlan(width, height) {
  const plan = temporalPlan(width, height, 64);
  const bytes = 16 + 104 * plan.guides + 48 * width * height + 32 * plan.rays;
  return { ...plan, bytes, guides: width * height, guide12: plan.kernel14 };
}

export function columnShader(source, stride, network, capture = false) {
  if (![1.5, 4].includes(stride) || !network?.trim()) throw Error('Invalid column trial');
  const kernel = readFileSync(resolve(here, 'columns.wgsl'), 'utf8');
  return specialize(source, 'thin', replaceOnce(kernel, '/*NET*/', network), 8, stride, capture);
}

function specialize(source, name, resolveSource, rowsPerTile, stride, capture) {
  // Keep fine and guide calls in distinct counters on the count replay.
  let s = replaceOnce(source, 'atomicAdd(&vt_stats.spans, 1u);', '');
  s = replaceOnce(s, 'atomicAdd(&vt_stats.samples, 1u);',
    'if(guiding){atomicAdd(&vt_stats.spans,1u);}else{atomicAdd(&vt_stats.samples,1u);}');
  // Snapshot the prefix of the original attenuated ray. The far contribution
  // includes attenuation by the foreground at the sample's original site.
  const prefix = 'dv_moment(e, tm);\n  }\n  ';
  if (!rowsPerTile) s = replaceOnce(s, prefix + 'if (dtau <= 0.0) { return; }', prefix +
    'if ((tm+obs.screen_cfg.z)*m_dlen<4.2){front12=vec4f(m_tau+dtau,m_emis);} if (dtau <= 0.0) { return; }');
  if (stride) {
    s = replaceOnce(s, 'kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER', 'kind != VT_PRIM_CLOUD');
    const hit = s.indexOf('fn m_hit(');
    const screen = s.indexOf('// A named cloud:', hit);
    if (hit < 0 || screen < 0) throw Error('Missing compact event');
    s = s.slice(0, hit) + s.slice(screen);
  }
  const a = s.indexOf('@compute', s.indexOf('// A shallow group'));
  const b = s.indexOf('  var knots =', a);
  const c = s.indexOf('  let w = u_acc.jit.w;', b);
  const e = s.indexOf('  let m = dv_mom', c);
  const tail = s.indexOf('fn dv_tree_level_color', e);
  if (a < 0 || b <= a || c <= b || e <= c || tail <= e) throw new Error('March entry point changed');

  let trace = replaceOnce(s.slice(b, c), 'let near = obs.reserved0.z - shift;', 'let near=max(obs.reserved0.z-shift,tMin11);');
  trace = replaceOnce(trace, 'dir, 1e20, shift * fp_rate', 'dir, tMax11, shift * fp_rate');
  trace = replaceOnce(trace, 'let stars_on =', 'm_far=min(m_far,tMax11); let stars_on =');
  if (!rowsPerTile) trace = replaceOnce(trace, 'm_emis *= emis_scale;', 'm_emis *= emis_scale; front12=vec4f(front12.x,front12.yzw*emis_scale);');
  const step = 'vert), fp / d_len) * u_acc.cfg.y';
  const scale = ['dense', 'anchor'].includes(name) ? '.5'
    : ['stride', 'thin'].includes(name) ? 'select(1.,3.,smooth12 && np==0u && vert>along/d_len)' : '1.';
  trace = replaceOnce(trace, step, step + ' * ' + scale);
  if (stride) {
    trace = replaceOnce(trace, step + ' * ' + scale, step + ' * ' + stride.toFixed(1));
    trace = replaceOnce(trace, 'let jit = dv_jitter(gid.xy);',
      'let jit = select(dv_jitter(gid.xy),vec3f(.5),u_acc.jit.w == 1.);');
    trace = trace.replaceAll('m_hit(hits.hit[hi], dust_on, stars_on);', 'm_screen(hits.hit[hi].t,hits.hit[hi].tau_v*dust_on);');
    trace = replaceOnce(trace, 'dv_froxel(xh, tm) * c', 'vec3f(0)');
    trace = replaceOnce(trace, 'add += dv_froxel(xh, tm) * (kd * step_w);', '');
    resolveSource = 'const DUMP=' + Boolean(capture) + ';\n' + resolveSource;
  }
  let write = replaceOnce(s.slice(c, e), 'w * m_tau', 'w * ot.x');
  write = replaceOnce(write, 'ot = mix(pt, ot, w);', 'if (!ANCHOR) {ot = mix(pt, ot, w);}');

  const options = rowsPerTile ? `const TILE=vec2u(8u,${rowsPerTile}u);
const ANCHOR=false;` : `var<private> front12:vec4f;
const ANCHOR=${name==='anchor'};
const SIDE=${name==='thin'?8:4}u;
const SPLIT=${name!=='mono'};
const ADAPT=${!['mono','split'].includes(name)};`;
  return s.slice(0,a)+`
var<private> guiding:bool;
var<private> smooth12:bool;
${options}
struct Ray11{a:vec4f,b:vec4f,t:vec4f}
struct Camera11{r0:vec4f,r1:vec4f,r2:vec4f,eye:vec4f,state:vec4f}
@group(3) @binding(0) var<uniform> camera:Camera11;
fn axis11(p:vec2f)->vec3f{
 let xy=(p*2.-vec2f(obs.cam_r0.w,obs.cam_r1.w))/obs.reserved0.y;
 return obs.cam_r0.xyz*xy.x+obs.cam_r1.xyz*xy.y-obs.cam_r2.xyz;
}
fn project11(v:vec3f)->vec2f{
 return .5*(vec2f(camera.r0.w,camera.r1.w)+camera.r2.w*vec2f(dot(v,camera.r0.xyz),dot(v,camera.r1.xyz))/max(1e-8,-dot(v,camera.r2.xyz)));
}
fn trace11(gid:vec3u,tMin11:f32,tMax11:f32)->Ray11{
 ${trace}
 return Ray11(ka,kb,ot);
}
fn write11(g:vec2u,x:vec4f,y:vec4f,z:vec4f){
 var ka=x;var kb=y;var ot=z;let gid=vec3u(g,0);
 ${write}
 textureStore(out_d,vec2i(g),vec4f(0));
}
` + s.slice(tail) + resolveSource;
}

export function expandedMarch() {
  const seen = new Set();
  function expand(path) {
    if (seen.has(path)) return '';
    seen.add(path);
    return readFileSync(path, 'utf8').replace(/^\/\/\s*#import\s+(.+)$/gm,
      (_, file) => expand(resolve(dirname(path), file.trim())));
  }
  return expand(resolve(here, '../../../src/shaders/photometric/dust-volume-march.wgsl'));
}

// Compile to stdout for offline validation, without writing into the source tree.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(shader(expandedMarch(), process.argv[2]));
}

// With compactSources() active, keep the five-interval smooth guide and
// session 14 predictor. Compare the same sites, changing only step length.
// "aggressive" also increases the step outside the smoothness test.
export function sparseSourceShader(source, trial, network) {
  const scales = new Map([
    ['control', '1.,3.'],
    ['guarded', '1.,8.'],
    ['aggressive', '4.,8.'],
  ]);
  if (!scales.has(trial)) throw Error('Unknown sparse source trial');
  const clouds = replaceOnce(source, 'kind != VT_PRIM_CLOUD && kind != VT_PRIM_CLUSTER',
    'kind != VT_PRIM_CLOUD');
  return replaceOnce(temporalShader(clouds, 64, network), 'select(1.,3.,smooth12',
    'select(' + scales.get(trial) + ',smooth12');
}

// Benchmark-only moving display. As in sparseSourceShader, direct compact
// light must be routed to the raster. Retain production step sizes inside
// the foreground and start the guide at the same radial distance.
export function foregroundShader(source, kpc, network) {
  if (!Number.isFinite(kpc) || kpc <= 0) throw Error('Expected positive finite foreground depth');
  const stepScale = ' * select(1.,3.,smooth12 && np==0u && vert>along/d_len)';
  let s = replaceOnce(sparseSourceShader(source, 'control', network), stepScale, '');
  const helper = readFileSync(resolve(here, 'foreground.wgsl'), 'utf8');
  const anchor = 'fn dims()';
  s = replaceOnce(s, anchor, `const FOREGROUND_KPC: f32 = ${kpc};\n${helper}\n${anchor}`);
  s = replaceOnce(s, 'var col:Column;', 'start=max(start,foreground_distance()/len);\n var col:Column;');
  // Calculate the split using the actual jittered ray. A private value is
  // local to this invocation and only read after the trace returns.
  s = replaceOnce(s, 'fn trace11(', 'var<private> foreground_end: f32;\nfn trace11(');
  s = replaceOnce(s, 'let near=max(obs.reserved0.z-shift,tMin11);',
    'foreground_end = foreground_distance() / d_len - shift;\n    let near=max(obs.reserved0.z-shift,tMin11);');
  s = replaceOnce(s, 'dir, tMax11, shift * fp_rate', 'dir, foreground_end, shift * fp_rate');
  s = replaceOnce(s, 'm_far=min(m_far,tMax11);', 'm_far=min(m_far,foreground_end);');
  return replaceOnce(s, 'let r=trace11(vec3u(site,0),-1e20,1e20);',
    'let front=trace11(vec3u(site,0),-1e20,1e20);\n let r=append_guide(front,a,foreground_end);');
}

// Benchmark only. Measure turbulent depth across the guide grid at the
// angular footprint of a march ray. Keep the complete ray, including gaps
// and distant layers. Alternate uniform sites and contrast-weighted sites.
export function transverseShader(source, network) {
  let s = sparseSourceShader(source, 'control', network);
  s = replaceOnce(s, 'j<=5u', 'j<=16u');
  s = replaceOnce(s, 'let f=f32(j)/5.;', 'let f=f32(j)/16.;');
  s = replaceOnce(s, 'let fp=max(.04*ds,4.*len*mid/obs.reserved0.y);',
    'let fp=2.*len*mid/obs.reserved0.y;');
  s = replaceOnce(s, 'let x=vt_sample(span,p,fp,VT_DUST);',
    'let x=vt_sample(span,p,fp,VT_DUST | VT_GAMER);');
  const site = 'let site=min(dims()-1u,tile*TILE+vec2u(phase%8u,phase/8u));';
  return replaceOnce(s, site, `var site=min(dims()-1u,tile*TILE+vec2u(phase%8u,phase/8u));
 if ((j & 1u) != 0u) {
   // Sample the 4x4 guide sites in proportion to the local change in
   // transmission. A floor retains support in transparent and opaque tiles.
   var cdf: array<f32,16>;
   var total=0.;
   let limit=extent()-1u;
   for (var i=0u;i<16u;i++) {
     let p=min(limit,tile*4u+vec2u(i%4u,i/4u));
     let tau=readGuide(p,gen12()).lo.x;
     let tx=readGuide(min(limit,p+vec2u(1,0)),gen12()).lo.x;
     let ty=readGuide(min(limit,p+vec2u(0,1)),gen12()).lo.x;
     let dt=abs(exp(-vec2f(tx,ty))-vec2f(exp(-tau)));
     total+=.02+max(dt.x,dt.y);
     cdf[i]=total;
   }
   let u=fract((f32(rank)+.5)/4096.+f32(j/2u)*.61803399);
   var k17=0u;
   while (k17<15u && cdf[k17]<=u*total) { k17++; }
   let sub=(j/2u+rank)%4u;
   let delta=vec2u(k17%4u,k17/4u)*2u+vec2u(sub%2u,sub/2u);
   site=min(dims()-1u,tile*TILE+delta);
 }`);
}

// Snapshot both directions of compactCoverage after cull, before guide.
// Compact emission is always direct. Reset only the diffuse predictor and
// its hidden state where any of its 4x4 detector pixels entered or left.
export function crossingShader(source, network, focus = false) {
  let s = sparseSourceShader(source, 'control', network);
  s = replaceOnce(s, 'let conf=select(0.,exp(-.4*dt-dl),valid);', `
 let tiles19=(dims()+7u)/8u;
 let word19=16u*indexOf(g.xy/4u,tiles19)+2u*(g.y%4u);
 let now19=9u*area(dims())+word19;
 let was19=9u*area(dims())+8u+word19;
 let bits19=0x000f000fu<<(4u*(g.x%4u));
 var entering=0u;var vacated=0u;
 for(var i=0u;i<2u;i++){
   let cur=bitcast<u32>(data12.pool[now19+i]);
   let prior=bitcast<u32>(data12.pool[was19+i]);
   entering|=bits19 & cur;
   vacated|=bits19 & prior;
 }
 let reset19=camera.state.x==1. && (entering|vacated)!=0u;
 let conf=select(0.,exp(-.4*dt-dl),valid && !reset19);`);
  // On newly exposed cells restore local guide contrast relative to the
  // nearest fresh rays. Keep the correction bounded in opaque columns.
  s = replaceOnce(s, 'let x0=blur14/max(sum,1e-24);', 'var x0=blur14/max(sum,1e-24);');
  s = replaceOnce(s, 'let f0=clamp(', `if(reset19){
   let fresh=mix(x0,x1,.5);
   let delta=clamp(guide.x-fresh.x,-.25,.25);
   x0=vec4f(max(0.,fresh.x+delta),fresh.yzw*exp(-.5*obs.k_ext_flags.xyz*delta));
   put(hist(g.xy,gen12()),x0);put(hist(g.xy,gen12())+4u,vec4f(0));return;
 }
 let f0=clamp(`);
  if (!focus) return s;
  // Preserve five evaluations. Concentrate the front intervals nearer
  // the observer and give each guide cell a stratified visit per hold.
  s = replaceOnce(s, 'let next=mix(start,end,f*f);',
    'let next=mix(start,end,f*f*(.5+.5*f));');
  return replaceOnce(s, 'let site=min(dims()-1u,tile*TILE+vec2u(phase%8u,phase/8u));', `
 let cell19=vec2u(phase%4u,(phase/4u)%4u);
 let off19=vec2u((phase/16u)%2u,phase/32u);
 let ga=readGuide(min(extent()-1u,tile*4u+cell19),gen12());
 let depth19=ga.z.x/max(.001,ga.lo.x);
 let inDust=ga.lo.x>.5 && ga.lo.x<8. && depth19<1.;
 let site=min(dims()-1u,tile*TILE+select(vec2u(phase%8u,phase/8u),2u*cell19+off19,inDust));`);
}

// Offsets are bytes. The resolve reads a fixed offset in the float pool
// following four counter words. Reject tiny or very thin grids where the
// rounded guide and ray arrays would overlap the mask.
export function crossingPlan(width, height) {
  const base = temporalPlan(width, height, 64);
  const maskOffset = 16 + 36 * width * height;
  if (base.bytes > maskOffset) throw Error('Grid too small for coverage layout');
  const maskBytes = 64 * base.rays;
  const countBytes = 8 * base.rays;
  return { ...base, maskOffset, maskBytes, countBytes, bytes: maskOffset + maskBytes };
}

// Paired guide experiment. All three interpolation kernels estimate
// T_fine / T_guide at the sparse site and restore T_guide at the receiver.
// Keep knot positions weighted by physical column, never by the ratio.
export function transmissionShader(source, network, split = false, estimator = 'ratio') {
  if (!['ratio', 'bounded', 'absolute'].includes(estimator)) throw Error('Unknown guide estimator');
  let s = sparseSourceShader(source, 'control', network);
  if (split) {
    // Split at a radial distance in scene units. Keep the total in lo
    // for the predictor, and retain the foreground in hi for transport.
    s = replaceOnce(s, '+5u*(indexOf(p,extent())', '+9u*(indexOf(p,extent())');
    s = replaceOnce(s, '26u*area(extent())', '34u*area(extent())');
    s = replaceOnce(s, '34u*area(extent())+16u', '42u*area(extent())+16u');
    s = replaceOnce(s, 'Column(fetch12(i),vec4f(0)', 'Column(fetch12(i),fetch12(i+5u)');
    s = replaceOnce(s, 'put(dst,old.lo);', 'put(dst,old.lo);put(dst+5u,old.hi);');
    s = replaceOnce(s, 'for(var j=1u;j<=5u;j++){', `
   let cut=clamp(.375/len,start,end);
   for(var j=1u;j<=9u;j++){`);
    s = replaceOnce(s, 'let f=f32(j)/5.;\n     let next=mix(start,end,f*f);', `
     let f=(f32(j)-4.)/5.;
     let next=select(mix(cut,end,f*f),mix(start,cut,f32(j)*.25),j<=4u);
     if(next<=t){continue;}`);
    s = replaceOnce(s, 'if(mid*len<4.2)', 'if(j<=4u)');
    s = replaceOnce(s, 'put(i,col.lo+col.hi);', 'put(i,col.lo+col.hi);put(i+5u,col.lo);');
    s = replaceOnce(s, 'let v=a.lo+a.hi;', 'let v=a.lo;');
    s = replaceOnce(s, 'max(abs(v-b.lo-b.hi),abs(v-c.lo-c.hi))', 'max(abs(v-b.lo),abs(v-c.lo))');
  }
  if (estimator === 'absolute') return s;
  // The raw ratio is ill-conditioned at opaque sites. The bounded trial
  // limits the guide change between site and receiver before averaging.
  // Only the estimated background emission traverses the front.
  const bounded = estimator === 'bounded';
  const sample = bounded ? 'exp(-min(v.x,60.)+clamp(site.z-guide.x,-.35,.35))'
    : 'exp(clamp(site.z-v.x,-20.,20.))';
  const light = split ? `
   let donor=guideAt(site.xy,gen12()).hi;
   let back=clamp(1.-donor.yzw/max(guideAt(site.xy,gen12()).lo.yzw,vec3f(1e-20)),vec3f(0),vec3f(1));
   let light=v.yzw*mix(vec3f(1),exp(obs.k_ext_flags.xyz*clamp(donor.x-col.hi.x,-1.,1.)),back);`
    : 'let light=v.yzw;';
  s = replaceOnce(s, 'blur14+=w*v;sharp+=sw*v;wide+=bw*v;', `
   ${light}
   let sampleT=vec4f(${sample},light);
   blur14+=w*sampleT;sharp+=sw*sampleT;wide+=bw*sampleT;`);
  const offset = bounded ? '' : 'guide.x';
  const floor = bounded ? '1e-28' : '1e-20';
  for (const [i, sum, weight] of [[0, 'blur14', 'sum'], [1, 'sharp', 'ws'], [2, 'wide', 'ww']]) {
    s = replaceOnce(s, `let x${i}=${sum}/max(${weight},1e-24);`, `
 let mean${i}=${sum}/max(${weight},1e-24);
 let x${i}=vec4f(max(0.,${offset}-log(max(mean${i}.x,${floor}))),mean${i}.yzw);`);
  }
  return s;
}

export function transmissionPlan(width, height, split = false) {
  const plan = temporalPlan(width, height, 64);
  return { ...plan, bytes: plan.bytes + (split ? 32 * plan.guides : 0) };
}
