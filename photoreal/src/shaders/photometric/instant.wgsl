// Diffusion-transfer print stages shared by every instant type. All
// behaviour is stock data (film/instant.ts). Two in-place passes:
//   spread: transferred density, after development (negative()).
//   print:  reflectance after dye diffusion and TiO₂ scattering.
// The reagent layer is recomputed analytically in both from the exposure
// seed, so pod-spread defects are stable while nothing changes.
@group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage,read> src: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> dst: array<vec4f>;
@group(0) @binding(6) var<storage,read> ip: array<vec4f>;

fn size() -> vec2i { return vec2i(cfg[0].xy); }
fn idx(p: vec2i) -> i32 {
  let q = clamp(p,vec2i(0),size()-1);
  return q.x + q.y*((size().x+15)/16*16);
}
fn um(p: vec2i) -> vec2f { return (vec2f(p)+0.5-0.5*cfg[0].xy)*cfg[0].z; }

fn mixHash(v: u32) -> u32 {
  var h = v*747796405u+2891336453u;
  h = ((h>>((h>>28u)+4u))^h)*277803737u;
  return (h>>22u)^h;
}
fn rnd(k: u32) -> f32 {
  let seed = bitcast<u32>(i32(ip[0].w));
  return f32(mixHash(mixHash(seed^0x51ed270bu)+k*0x85ebca6bu)>>8u)/16777216.0;
}
fn noise1(x: f32, k: u32) -> f32 {
  let i = floor(x);
  let t = x-i;
  let a = f32(mixHash(bitcast<u32>(i32(i))+k*0x68e31da4u)>>8u)/8388608.0-1.0;
  let b = f32(mixHash(bitcast<u32>(i32(i)+1)+k*0x68e31da4u)>>8u)/8388608.0-1.0;
  return mix(a,b,t*t*(3.0-2.0*t));
}

// Reagent thickness h (relative to nominal) and coverage m. The pod
// bursts at the bottom edge (v=+1) and rollers spread it toward the
// trap at the top (v=-1). x, y in µm; u, v in [-1,1] across the gate.
fn reagent(p: vec2i) -> vec2f {
  let pos = um(p);
  let extent = ip[1].xy;
  let uv = pos/extent;
  var h = 1.0;
  // Streaks along the spread direction from roller gap variation.
  let s = ip[7].w;
  h *= 1.0+s*(0.7*noise1(uv.x*7.0+13.0*rnd(1u),1u)+0.3*noise1(uv.x*29.0,2u));
  // Roller marks: one thin band and one dirty-roller spot per turn.
  let period = ip[9].y;
  if (ip[9].z>0.0 && period>0.0) {
    let phase = fract((pos.y+extent.y)/period+rnd(3u));
    let band = exp(-pow((phase-0.5)/0.012,2.0));
    let dx = (uv.x-(2.0*rnd(4u)-1.0)*0.8)*extent.x;
    let dy = (phase-0.5)*period;
    let spot = exp(-(dx*dx+dy*dy)/(2.0*pow(0.012*extent.x,2.0)));
    h *= 1.0-ip[9].z*(0.25*band+0.9*spot*step(0.5,ip[9].w));
  }
  // Short or dried reagent stops before the trap. The front lags at the
  // corners, where the spread is least constrained.
  var m = 1.0;
  let deficit = ip[9].x;
  if (deficit>0.0) {
    let front = -1.0+deficit*(1.0+1.5*uv.x*uv.x)+0.15*deficit*noise1(uv.x*5.0,5u);
    m = smoothstep(front-0.005,front+0.02,uv.y);
    h *= mix(0.7,1.0,smoothstep(front,front+0.25,uv.y));
  }
  // Bubbles: unspread discs. Crystals: dendritic spots of poor transfer.
  let r = min(extent.x,extent.y);
  for (var k=0u; k<u32(ip[10].x); k++) {
    let c = vec2f(2.0*rnd(100u+k)-1.0,2.0*rnd(200u+k)-1.0)*extent*0.95;
    let radius = r*(0.006+0.02*rnd(300u+k));
    m *= smoothstep(0.8*radius,radius,distance(pos,c));
  }
  for (var k=0u; k<u32(ip[10].y); k++) {
    let c = vec2f(2.0*rnd(400u+k)-1.0,2.0*rnd(500u+k)-1.0)*extent*0.95;
    let q = pos-c;
    let angle = atan2(q.y,q.x);
    let radius = r*(0.01+0.03*rnd(600u+k))*(0.55+0.45*abs(cos(3.0*angle+6.0*rnd(700u+k)))*(0.8+0.2*noise1(angle*7.0,k)));
    h *= 1.0-0.7*(1.0-smoothstep(0.3*radius,radius,length(q)));
  }
  return vec2f(max(h,0.0),m);
}

@compute @workgroup_size(8,8)
fn spread(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let i = idx(p);
  var d = dst[i].rgb;
  let dmin = ip[17].rgb;
  // Net image density: unwanted dye absorption, then silver tone, then
  // fading and fog with age. Chemistry cannot create negative density.
  var net = max(d-dmin,vec3f(0));
  net = max(vec3f(0),vec3f(dot(ip[5].xyz,net),dot(ip[6].xyz,net),dot(ip[7].xyz,net)));
  net *= ip[8].rgb*ip[12].rgb;
  d = dmin+net+ip[8].w;
  // Development efficiency follows reagent thickness and the trap edge.
  let pos = um(p);
  let edge = min(ip[1].x-abs(pos.x),ip[1].y-abs(pos.y));
  let trap = 1.0-ip[5].w*(1.0-smoothstep(0.0,ip[6].w,edge));
  let layer = reagent(p);
  d *= trap*mix(1.0,clamp(layer.x,0.0,1.3),ip[0].y);
  dst[i] = vec4f(d,dst[i].w);
}

fn finish(p: vec2i, light: vec3f) -> vec3f {
  // Receiver white (TiO₂ with any yellowing) and surface flare.
  var rgb = ip[14].rgb*ip[13].rgb*light+ip[14].w;
  // Where no reagent arrived the negative shows through the clear sheet.
  rgb = mix(ip[11].rgb,rgb,mix(1.0,reagent(p).y,ip[0].y));
  // Opacifier still clearing, then any lasting residual tint.
  return mix(rgb,ip[15].rgb,ip[15].w)*ip[16].rgb;
}

// Presentation: the image window sits off-centre in the print (SX-70's
// wide bottom border holds the spent pod). Gather the gate through that
// offset, then the border edition and, on a table, a soft shadow.
@compute @workgroup_size(8,8)
fn print(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let mode = ip[20].w;
  if (mode==0.0) {
    dst[idx(p)] = vec4f(finish(p,src[idx(p)].rgb),1);
    return;
  }
  let q = um(p);
  let offset = ip[18].zw;
  let gate = ip[1].xy;
  let film = p-vec2i(round(offset/cfg[0].z));
  let rel = q-offset;
  // Ragged reagent margin on peel-apart prints.
  let ragged = ip[21].w*vec2f(noise1(rel.y/1500.0,31u),noise1(rel.x/1500.0,37u));
  let inside = abs(rel)-(gate+ragged);
  let printEdge = abs(q)-ip[18].xy;
  let grain = 1.0+ip[19].w*(0.6*noise1(q.x/90.0+0.37*floor(q.y/90.0),41u)+0.4*noise1(q.y/23.0,43u));
  var rgb = ip[19].rgb*grain;
  if (all(inside<vec2f(0))) {
    rgb = finish(film,src[idx(film)].rgb);
    let rim = -max(inside.x,inside.y);
    rgb = mix(ip[21].rgb,rgb,smoothstep(0.0,400.0,rim)*0.6+0.4*step(150.0,rim));
  }
  if (any(printEdge>vec2f(0))) {
    // Table: matte surface with a soft contact shadow from the print.
    let gap = length(max(printEdge-vec2f(-1500.0,-2500.0),vec2f(0)));
    rgb = ip[20].rgb*(1.0-0.45*exp(-gap/2500.0))*grain;
  }
  dst[idx(p)] = vec4f(rgb,1);
}
