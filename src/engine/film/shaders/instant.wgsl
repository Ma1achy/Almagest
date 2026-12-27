// Diffusion-transfer print stages shared by every instant type. All
// behaviour is stock data (engine/film/instant/index.ts). Two in-place passes:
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
  // Pressure lines: thin bands across the spread where the roller gap
  // briefly changed (a hesitation or a ridge), at seeded positions.
  if (ip[22].x>0.0) {
    for (var k=0u; k<3u; k++) {
      let y0 = (2.0*rnd(800u+k)-1.0)*0.9;
      let width = 0.002+0.004*rnd(810u+k);
      let line = exp(-pow((uv.y-y0)/width,2.0))*step(rnd(820u+k),0.75);
      h *= 1.0+ip[22].x*(0.35*rnd(830u+k)-0.25)*line*(0.8+0.2*noise1(uv.x*11.0,840u+k));
    }
  }
  // Excess reagent bunched against the trap: a thick lobed blob at the
  // trailing edge, where the rollers release the spread.
  if (ip[22].y>0.0) {
    let cx = (2.0*rnd(850u)-1.0)*0.6;
    let reach = 0.05+0.1*rnd(851u);
    let lobes = 1.0+0.4*noise1(uv.x*9.0,852u);
    let blob = exp(-pow((uv.x-cx)/(0.35*lobes),2.0))*exp(-max(0.0,uv.y+1.0)/(reach*lobes));
    h *= 1.0+0.6*ip[22].y*blob;
  }
  // Mottle: low-frequency uneven transfer as the reagent dries.
  if (ip[22].z>0.0) {
    let n = noise1(uv.x*6.0+noise1(uv.y*6.0,860u)*2.0,861u)+0.5*noise1(uv.y*13.0+noise1(uv.x*13.0,862u)*2.0,863u);
    h *= 1.0+ip[22].z*0.5*n;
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


// Relative reagent thickness for the development clock (1 = nominal).
fn thickness(layer: vec2f) -> f32 {
  return max(0.05,mix(1.0,layer.x,ip[0].y));
}

// Transfer fraction per dye (CHEMISTRY.md §4.3-4.4): the pH clock stops
// diffusion at θ = a·atan(t/a) with a ∝ h^β, each dye arrives after the
// delay with τ ∝ h, normalised to the fitted curve, times the yield.
fn transferred(h: f32) -> vec3f {
  if (ip[0].z==0.0) { return vec3f(1); }
  let a = ip[31].y*pow(h,ip[31].w);
  let t = ip[30].w;
  let theta = select(a*atan(t/max(a,1e-6)),a*1.5707963,t<0.0);
  let u = max(0.0,ip[31].x*theta-ip[31].z);
  return (1.0-exp(-u/(ip[30].xyz*h)))/ip[32].xyz*ip[33].xyz;
}

// Opacifier veil reflection density (§4.5): a sigmoid in time per channel,
// half-times ∝ h^β, plus any fast clearing-layer share.
fn veiled(h: f32) -> vec3f {
  let t = ip[30].w;
  if (ip[0].z==0.0 || t<0.0) { return vec3f(0); }
  let s = pow(h,ip[31].w);
  let k = ip[15].w;
  let slow = 1.0/(1.0+pow(vec3f(t)/(ip[34].xyz*s),vec3f(k)));
  let fast = 1.0/(1.0+pow(t/(ip[35].x*s),k));
  return ip[15].rgb*mix(slow,vec3f(fast),ip[34].w);
}

@compute @workgroup_size(8,8)
fn spread(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let i = idx(p);
  var d = dst[i].rgb;
  let layer = reagent(p);
  let f = transferred(thickness(layer));
  var dmin = ip[17].rgb;
  // Net image density: unwanted dye absorption, then silver tone, then
  // fading and fog with age. Chemistry cannot create negative density.
  var net = max(d-dmin,vec3f(0));
  net = max(vec3f(0),vec3f(dot(ip[5].xyz,net),dot(ip[6].xyz,net),dot(ip[7].xyz,net)));
  if (ip[32].w>0.0) {
    // Short-pulled B&W: lower slope and Dmax, Dmin unchanged.
    let g = min(f,vec3f(1));
    net = min(net*(0.75+0.25*g),vec3f(ip[33].w)*(0.92+0.08*g));
  } else {
    net *= f;
    dmin *= f;
  }
  net *= ip[8].rgb*ip[12].rgb;
  d = dmin+net+ip[8].w;
  // Development efficiency follows reagent supply and the trap edge.
  let pos = um(p);
  let edge = min(ip[1].x-abs(pos.x),ip[1].y-abs(pos.y));
  let trap = 1.0-ip[5].w*(1.0-smoothstep(0.0,ip[6].w,edge));
  d *= trap*mix(1.0,clamp(layer.x,0.0,1.3),ip[0].y);
  dst[i] = vec4f(d,dst[i].w);
}

fn finish(p: vec2i, light: vec3f) -> vec3f {
  let layer = reagent(p);
  // Receiver white (TiO₂ with any yellowing) under the opacifier veil still
  // clearing (a density in front of the image), then surface flare.
  var rgb = ip[14].rgb*ip[13].rgb*light*pow(vec3f(10.0),-veiled(thickness(layer)))+ip[14].w;
  // Where no reagent arrived the negative shows through the clear sheet.
  rgb = mix(ip[11].rgb,rgb,mix(1.0,layer.y,ip[0].y));
  // Any lasting residual tint.
  return rgb*ip[16].rgb;
}

// Edge notches cut into the sheet (Type 55 and 665 negatives carry a code
// of them). Rows 24-27: edge (0 left, 1 right, 2 top, 3 bottom), centre
// along the edge, width and depth in µm; negative depth cuts a V.
fn notched(q: vec2f) -> bool {
  for (var k=0; k<i32(ip[23].w); k++) {
    let n = ip[24+k];
    let e = i32(n.x);
    let hs = ip[18].xy;
    let along = select(q.x,q.y,e<2);
    let inward = select(select(hs.y+q.y,hs.y-q.y,e==3),select(hs.x+q.x,hs.x-q.x,e==1),e<2);
    let depth = abs(n.w);
    let reach = select(0.5*n.z,0.5*n.z*(1.0-inward/depth),n.w<0.0);
    if (inward<depth && abs(along-n.y)<reach) { return true; }
  }
  // Edge code: rows of punched holes along one edge (Type 55 P/N). The
  // outer row runs three holes on, one off; inner rows carry the code.
  let c0 = ip[28];
  let c1 = ip[29];
  if (c0.w>0.0) {
    let e = i32(c0.x);
    let hs = ip[18].xy;
    let along = select(q.x,q.y,e<2);
    let inward = select(select(hs.y+q.y,hs.y-q.y,e==3),select(hs.x+q.x,hs.x-q.x,e==1),e<2);
    let row = round((inward-c1.x)/c1.y);
    let cell = round(along/c0.y);
    if (row>=0.0 && row<c0.w) {
      let centre = vec2f(cell*c0.y,c1.x+row*c1.y);
      let on = select(rnd(1000u+u32(abs(cell)+64.0*row))<c1.z,(i32(abs(cell))%4)!=3,row==0.0);
      if (on && distance(vec2f(along,inward),centre)<0.5*c0.z) { return true; }
    }
  }
  return false;
}

// Scanned sheet negative (peel-apart P/N): the image inside the reagent
// margin, clear base beyond it, a fog line where the reagent front
// stopped, lift-off flecks where the emulsion tore when peeling, notches,
// and the bare scanner bed (zero density) outside the sheet.
@compute @workgroup_size(8,8)
fn sheet(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p>=size())) { return; }
  let q = um(p);
  let offset = ip[18].zw;
  let film = p-vec2i(round(offset/cfg[0].z));
  let rel = q-offset;
  let ragged = ip[21].w*vec2f(noise1(rel.y/1500.0,31u),noise1(rel.x/1500.0,37u));
  let inside = abs(rel)-(ip[1].xy+ragged);
  let dmin = ip[17].rgb+ip[19].rgb;
  var d = dmin;
  let rim = -max(inside.x,inside.y);
  if (rim>0.0) {
    d = src[idx(film)].rgb;
    // Lift-off: small torn patches of emulsion near the image edge.
    for (var k=0u; k<u32(ip[23].y); k++) {
      let side = rnd(900u+k);
      let t = 2.0*rnd(910u+k)-1.0;
      let edgePoint = select(vec2f(t*ip[1].x,sign(side-0.75)*ip[1].y),vec2f(sign(side-0.25)*ip[1].x,t*ip[1].y),side<0.5);
      let c = edgePoint*(1.0-0.04*rnd(920u+k));
      let r = 300.0+1500.0*rnd(930u+k);
      let lobed = r*(0.6+0.4*noise1(atan2(rel.y-c.y,rel.x-c.x)*3.0,940u+k));
      d = mix(dmin,d,smoothstep(0.7*lobed,lobed,distance(rel,c)));
    }
  } else {
    // Reagent front: a thin line of extra fog just beyond the image.
    d += ip[23].z*exp(-pow((-rim-200.0)/150.0,2.0));
  }
  if (any(abs(q)>ip[18].xy) || notched(q)) { d = vec3f(0); }
  dst[idx(p)] = vec4f(d,src[idx(film)].w);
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
  if (any(printEdge>vec2f(0)) || notched(q)) {
    // Table: matte surface with a soft contact shadow from the print.
    let gap = length(max(printEdge-vec2f(-1500.0,-2500.0),vec2f(0)));
    rgb = ip[20].rgb*(1.0-0.45*exp(-gap/2500.0))*grain;
  }
  dst[idx(p)] = vec4f(rgb,1);
}
