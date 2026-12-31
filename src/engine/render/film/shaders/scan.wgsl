fn transmission(density: vec3f) -> vec3f {
  return exp(-2.302585*clamp(density,vec3f(-30),vec3f(40)));
}

fn transport(p: vec2i,axis: vec2i,sigma: f32,reflect: bool) {
  if (any(p>=size())) { return; }
  var signal = blur(p,axis,vec3f(sigma/cfg[0].z));
  if (reflect) { signal = transmission(signal); }
  dst[idx(p)] = vec4f(signal,1);
}
fn veil(p: vec2i,axis: vec2i,sigma: f32,carried: bool) -> f32 {
  let r = min(96,i32(ceil(3.4*sigma)));
  var acc = 0.0;
  var norm = 0.0;
  for (var i= -r; i<=r; i++) {
    let w = exp(-0.5*f32(i*i)/max(sigma*sigma,0.012));
    let v = src[idx(p+i*axis)];
    acc += w*select(dot(v.rgb,vec3f(1.0/3.0)),v.w,carried);
    norm += w;
  }
  return acc/norm;
}
// source: instant film stock data, dye and veil diffusion widths in micrometres
@compute @workgroup_size(8,8)
fn dye_x(@builtin(global_invocation_id) g: vec3u) { transport(vec2i(g.xy),vec2i(1,0),cfg[1020].x,false); }
@compute @workgroup_size(8,8)
fn dye_y(@builtin(global_invocation_id) g: vec3u) { transport(vec2i(g.xy),vec2i(0,1),cfg[1020].x,true); }
@compute @workgroup_size(8,8)
fn white_x(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  let rgb = blur(p,vec2i(1,0),vec3f(cfg[1020].y/cfg[0].z));
  let w = select(0.0,veil(p,vec2i(1,0),cfg[1020].w/cfg[0].z,false),cfg[1020].z>0.0);
  dst[idx(p)] = vec4f(rgb,w);
}
@compute @workgroup_size(8,8)
fn white_y(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  if (any(p>=size())) { return; }
  var rgb = blur(p,vec2i(0,1),vec3f(cfg[1020].y/cfg[0].z));
  if (cfg[1020].z>0.0) { rgb = mix(rgb,vec3f(veil(p,vec2i(0,1),cfg[1020].w/cfg[0].z,true)),cfg[1020].z); }
  dst[idx(p)] = vec4f(rgb,1);
}

// #import ../../shaders/srgb.wgsl
@vertex
fn fullscreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.0-1.0,0,1);
}
fn gaussian(u: vec3f,v: vec3f) -> vec3f {
  let radial = clamp(u,vec3f(0.5/4294967296.),vec3f(1));
  return sqrt(max(vec3f(0),-2.*log(radial)))*cos(6.2831853*v);
}

fn printRatio(x: vec3f, black: vec3f, scale: f32) -> vec3f {
  let inv = exp(-max(x,vec3f(0)));
  let value = max(vec3f(0),exp(min(x,vec3f(0)))-black*inv);
  return value/(scale*(1.-black)*inv+value);
}

fn encodeRGB(rgb: vec3f) -> vec3f {
  return linear_to_srgb(rgb);
}

fn readDyes(dyes:vec3f) -> vec3f {
  var signal=vec3f(0);
  for (var j=0; j<31; j++) {
    let basis = cfg[273+j];
    signal += cfg[304+j].rgb*transmission(vec3f(basis.w+dot(basis.rgb,dyes)));
  }
  return signal;
}
@compute @workgroup_size(8,8)
fn scanner_light(@builtin(global_invocation_id) g:vec3u) {
  let p=vec2i(g.xy);
  if(any(p>=size())) { return; }
  dst[idx(p)]=vec4f(readDyes(src[idx(p)].rgb-cfg[11].rgb),0);
}

// source: ESTIMATE, 0.45 mm sigma scanner PSF
fn scanGlare(p:vec2i,phase:f32) -> vec3f {
  var sum=vec3f(0);
  for(var i=0;i<16;i++) {
    let angle=2.399963*f32(i)+6.2831853*phase;
    let r=450./cfg[0].z*normal_radius((f32(i)+.5)/16.);
    let delta=vec2i(round(r*vec2f(cos(angle),sin(angle))));
    sum+=src[idx(p+delta)].rgb;
  }
  return sum/16.;
}

fn scan_pixel(pos: vec4f) -> vec4f {
  let key = vec3u(vec2u(pos.xy),u32(cfg[9].w)^0xf381937bu);
  let u = (vec3f(hash(hash(key)))+0.5)/4294967296.0;
  let v = vec3f(hash(key.zxy))/4294967296.0;
  let z = gaussian(u,v);
  var d = src[idx(vec2i(pos.xy))].rgb;
  let slide = cfg[14].x>0.0;
  let speck = select(0.0,specks(um(vec2i(pos.xy))),cfg[985].x+cfg[985].y+cfg[985].z>0.0);
  let reflection = cfg[10].x>0.0;
  var signal = select(transmission(d+speck),d*exp2(-3.3219*speck),reflection);
  var clear = transmission(cfg[11].rgb);
  if (cfg[1006].y>0.) {
    signal=mix(d,scanGlare(vec2i(pos.xy),u.x),cfg[1006].y)*exp2(-3.3219*speck);
    clear=cfg[335].rgb;
  } else if (!reflection && cfg[10].y==0.0) {
    let dyes = select(d-cfg[11].rgb,d,slide);
    signal = vec3f(0);
    for (var j=0; j<31; j++) {
      let basis = cfg[273+j];
      signal += cfg[304+j].rgb*transmission(vec3f(basis.w+dot(basis.rgb,dyes)+speck));
    }
    clear = cfg[335].rgb;
  }
  signal = max(signal,vec3f(0));
  let light = max(vec3f(1e-5),signal+z*select(cfg[12].w,inverseSqrt(max(1.,exposure.w)),exposure.w>1.)*sqrt(signal*100000.0+900.0)/100000.0);
  var rgb = light;
  if (slide && cfg[1004].w>1.5) {
    rgb = light*cfg[1004].rgb;
  }
  if (reflection) {
    rgb = light;
  } else if (!slide) {
    let measured = (log(max(clear,vec3f(1e-37)))-log(light))*0.43429448;
    let grey = select(vec3f(.59),vec3f(.70),cfg[10].y>0.0);
    let centre = select(grey,cfg[1004].rgb,cfg[1004].w>0.0 && cfg[1004].w<1.5);
    let rel = measured-centre;
    let net = mix(vec3f(dot(rel,vec3f(1.0/3.0))),rel,cfg[787].z)+grey;
    let clearRel = mix(vec3f(dot(-centre,vec3f(1.0/3.0))),-centre,cfg[787].z);
    let black = select(vec3f(0),exp(6.447238*clearRel),cfg[787].w>0.);
    rgb = printRatio(6.447238*(net-grey),black,4.555556);
    if (cfg[1005].x>0.0) {
      let bk = printRatio(6.447238*clearRel,black,4.555556);
      let m = dot(bk,vec3f(1.0/3.0));
      rgb = mix(rgb,(rgb-bk)/max(vec3f(1.0)-bk,vec3f(1e-3))*(1.0-m)+m,cfg[1005].x);
    }
    if (cfg[335].w>0.0) {
      for (var c=0; c<3; c++) {
        let x = clamp((net[c]+.25)*64.0,0.0,127.999);
        let j = 336+i32(x);
        rgb[c] = mix(cfg[j][c],cfg[j+1][c],fract(x));
      }
    } else if (cfg[787].y>0.0) {
      rgb = printRatio(cfg[787].y*(net-cfg[466].rgb),vec3f(0),1.);
    }
  }
  if (cfg[2].z==4.) {
    let peak=max(rgb.r,max(rgb.g,rgb.b));
    if (peak>.8) { rgb *= (.8+.18*(1.-exp((.8-peak)/.18)))/peak; }
  }
  rgb += (u-0.5)/3294.6;
  rgb = clamp(rgb,vec3f(0),vec3f(1));
  if (cfg[10].w>0.0) {
    rgb = mat3x3f(vec3f(.822462,.033194,.017083),vec3f(.177538,.966806,.072397),
                  vec3f(0,0,.910520))*rgb;
  }
  return vec4f(encodeRGB(rgb),1);
}

@fragment
fn scan(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return scan_pixel(pos);
}

@compute @workgroup_size(8,8)
fn scan_buffer(@builtin(global_invocation_id) gid: vec3u) {
  let p = vec2i(gid.xy);
  if (any(p >= size())) { return; }
  dst[idx(p)] = scan_pixel(vec4f(vec2f(p),0.0,1.0));
}
