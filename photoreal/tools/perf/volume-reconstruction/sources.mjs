// Display experiment only. Keep the producer's continuum/line split and
// the active filter's flux. dust_emit was zeroed before the LOD test.
// Neither the population reduction nor the tree may read this SED again.
export function compactSources(source) {
  function patch(old, replacement) {
    if (source.split(old).length !== 2) throw Error('Changed source projection: ' + old);
    source = source.replace(old, () => replacement);
  }
  patch('if (!is_star_like) {', `let compact = archetype == VOLUME_CLUSTER ||
      (archetype == ARCHETYPE_HII_NEBULA && splat_scores(sp).w >= 2.);
  if (!is_star_like && !compact) {`);
  patch('if (nuclear_point(pop_u))', 'if (!compact && nuclear_point(pop_u))');
  patch('if (max_flux_raw <= 0.)', 'if (!compact && max_flux_raw <= 0.)');
  // Match the projected second radial moment. The existing negative sigma
  // path integrates a circular Gaussian over pixel edges using erf.
  patch('let half_width = select(2., 5.5 * obs.low_origin.w + .5, sp.quat.w == 2.);',
    `var sigma = select(0., obs.low_origin.w, sp.quat.w == 2.);
    if (compact) {
      let q = sp.quat * inverseSqrt(max(dot(sp.quat,sp.quat),1e-20));
      let jx = r0 + slope.x*r2;
      let jy = r1 + slope.y*r2;
      let x = (jx + 2.*cross(q.xyz, cross(q.xyz,jx)-q.w*jx))*sp.scale;
      let y = (jy + 2.*cross(q.xyz, cross(q.xyz,jy)-q.w*jy))*sp.scale;
      sigma = max(.01,s_eff_s*sqrt(.5*(dot(x,x)+dot(y,y))));
    }
    let half_width = select(2., 5.5*sigma+.5, sigma>0.);`);
  patch('select(1. - transmission_weight, -obs.low_origin.w, sp.quat.w == 2.)',
    'select(1. - transmission_weight, -sigma, sigma>0.)');
  return source;
}

// Benchmark only. One static catalogue across both camera poses. Compare
// each source BEFORE union, so overlapping wings cannot mask a departure.
// Each tile appends eight words per direction after all count pairs.
export function compactCoverage(source) {
  const anchor = 'let depth = shift-mu_v.z;';
  if (source.split(anchor).length !== 2) throw Error('Changed projection');
  return `@group(0) @binding(10) var<uniform> last19:array<vec4f,4>;
fn footprint19(p:vec3f,q:vec4f,scale:vec3f,a:vec4f,b:vec4f,c:vec4f,near:f32)->vec4f{
 let depth=-dot(p,c.xyz);
 if(depth<=near){return vec4f(0,0,-1,-1);}
 let slope=vec2f(dot(p,a.xyz),dot(p,b.xyz))/depth;
 let jx=a.xyz+slope.x*c.xyz;
 let jy=b.xyz+slope.y*c.xyz;
 let x=(jx+2.*cross(q.xyz,cross(q.xyz,jx)-q.w*jx))*scale;
 let y=(jy+2.*cross(q.xyz,cross(q.xyz,jy)-q.w*jy))*scale;
 let sigma=max(.01,c.w/depth*sqrt(.5*(dot(x,x)+dot(y,y))));
 return vec4f(vec2f(a.w,b.w)+slope*c.w,1.41421356*(5.5*sigma+.5),2.*sigma+.5);
}
fn mark19(cur:vec4f,old:vec4f,side:u32){
 if(cur.z<0.){return;}
 let lo=max(vec2i(0),vec2i(floor((cur.xy-cur.z)/16.)));
 let hi=min(vec2i(obs.tile_cfg.xy)-1,vec2i(floor((cur.xy+cur.z)/16.)));
 for(var y=lo.y;y<=hi.y;y++){
  for(var x=lo.x;x<=hi.x;x++){
   let origin=vec2f(f32(x),f32(y))*16.;
   let tile=u32(y)*u32(obs.tile_cfg.x)+u32(x);
   let base=2u*u32(obs.tile_cfg.z)+16u*tile+side;
   for(var w=0u;w<8u;w++){
    var mask=0u;
    for(var i=0u;i<32u;i++){
     let p=origin+vec2f(f32(i%16u),f32(w*2u+i/16u))+.5;
     let a=distance(p,cur.xy);let b=distance(p,old.xy);
     if((a<=cur.z && b>old.z)||(a<=cur.w && b>old.w)){mask|=1u<<i;}
    }
    if(mask!=0u){atomicOr(&tile_counts[base+w],mask);}
   }
  }
 }
}
`+compactSources(source).replace(anchor, `if(compact && last19[2].w>0.){
      let q19=sp.quat*inverseSqrt(max(dot(sp.quat,sp.quat),1e-20));
      let cur19=footprint19(pos-camera_eye_world_3d(obs),q19,sp.scale,obs.cam_r0,obs.cam_r1,vec4f(r2,obs.reserved0.y),obs.reserved0.z);
      let old19=footprint19(pos-last19[3].xyz,q19,sp.scale,last19[0],last19[1],last19[2],obs.reserved0.z);
      if(any(cur19!=old19)){mark19(cur19,old19,0u);mark19(old19,cur19,8u);}
    }
    ${anchor}`);
}

// Replay only. Each input stores the sum of compact flux * T(depth) *
// pixel-integrated weight in rgb and peak total foreground in w. Difference
// AFTER summation: an equal replacement does not expose a new column.
// Estimate display codes using the local slope of a power-law response.
// No detector samples or reference images enter the rendered light.
export function visibleMask(width, height, previous, current, threshold = 2) {
  const columns = Math.ceil(width / 16);
  const mask = new Uint32Array(columns * Math.ceil(height / 16) * 16);
  if (!previous) return mask;
  for (const frame of [previous, current]) {
    if (frame.flux.length !== 4 * width * height || frame.rgb.length !== frame.flux.length) {
      throw Error('Expected full-resolution RGBA captures');
    }
  }
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    const peak = Math.max(1e-20, previous.flux[p + 3], current.flux[p + 3]);
    let score = 0;
    for (let k = p; k < p + 3; k++) {
      const diff = current.flux[k] - previous.flux[k];
      const code = (diff > 0 ? current : previous).rgb[k];
      const level = code * diff / (2.2 * peak);
      if (Math.abs(level) > Math.abs(score)) score = level;
    }
    if (Math.abs(score) <= threshold) continue;
    const x = i % width, y = Math.floor(i / width);
    const tile = Math.floor(y / 16) * columns + Math.floor(x / 16);
    const word = 16 * tile + (score < 0 ? 8 : 0) + Math.floor((y % 16) / 2);
    mask[word] |= 1 << (x % 16 + 16 * (y % 2));
  }
  return mask;
}
