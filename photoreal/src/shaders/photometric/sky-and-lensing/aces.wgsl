// Copyright Contributors to the ACES Project and Contributors to the OpenColorIO Project.
// WGSL adaptation of the ACES 2 forward transform (licences in public/aces).
// https://github.com/aces-aswf/aces-core/blob/main/lib/Lib.Academy.OutputTransform.ctl
// Constants and matrices from tools/bake-aces.py's OCIO 2.6 GPU processor.
// The direct evaluation covers highlights and cells where a 65³ cube misses
// the code-value tolerance, particularly along the moving gamut cusps.
@group(0) @binding(16) var aces_cube: texture_3d<f32>;
@group(0) @binding(17) var aces_sampler: sampler;
@group(0) @binding(18) var<storage, read> aces_tables: array<vec4f>;

fn srgb_encode(x: vec3f) -> vec3f {
  // IEC 61966-2-1, also the transfer function of Display P3.
  return select(1.055*pow(x,vec3f(1.0/2.4))-0.055,12.92*x,x<=vec3f(0.0031308));
}

fn aces_toe(x: f32, bound: f32, k: f32, toe: f32) -> f32 {
  if (x > bound) { return x; }
  let k2 = max(toe,0.001);
  let k1 = sqrt(k*k+k2*k2);
  let a = x*(bound+k1)/(bound+k2);
  return 0.5*(a-k1+sqrt((a-k1)*(a-k1)+4.0*k2*a));
}

fn aces_intersect(j: f32, m: f32, focus: f32, gain: f32) -> f32 {
  let scaled = m/gain;
  let a = scaled/focus;
  let b = select(1.0+scaled+100.0*a,1.0-scaled,j<focus);
  let c = select(100.0*scaled+j,j,j<focus);
  let det = b*b + select(-4.0,4.0,j<focus)*a*c;
  return 2.0*c/(b+sqrt(max(det,0.0)));
}

fn aces_gamut(j: f32, m: f32, h: f32, reach: f32) -> vec2f {
  if (m<=0.0 || j>=100.0) { return vec2f(j,0); }
  // The cusp table has knots at primary and secondary hues, so unlike
  // the reach table its samples are not uniformly spaced in degrees.
  var lo = 0u;
  var hi = 362u;
  while (hi-lo>1u) {
    let mid = (lo+hi)/2u;
    if (aces_tables[mid].w<h) { lo=mid; } else { hi=mid; }
  }
  let a = aces_tables[lo];
  let b = aces_tables[hi];
  let cusp = mix(a.xyz,b.xyz,(h-a.w)/(b.w-a.w));
  let focus = mix(cusp.x,34.096539,min(1.0,1.3-cusp.x/100.0));
  let thr = mix(cusp.x,100.0,0.3);
  let g = max(0.0,log((100.0-thr)/max(0.0001,100.0-j))/log(10.0));
  let gain = 135.0*(1.0+g*g);
  let ji = aces_intersect(j,m,focus,gain);
  let jc = aces_intersect(cusp.x,cusp.y,focus,gain);
  let slope = select(100.0-ji,ji,ji<focus)*(ji-focus)/(focus*gain);
  let lower = jc*pow(ji/jc,0.877192974)/(cusp.x/cusp.y-slope);
  let upper = cusp.y*(100.0-jc)*pow(max(0.0,100.0-ji)/(100.0-jc),cusp.z)/(slope*cusp.y+100.0-cusp.x);
  let s = 0.12*cusp.y;
  let t = max(s-abs(lower-upper),0.0)/s;
  let boundary = min(lower,upper)-t*t*t*s/6.0;
  if (boundary<=0.0) { return vec2f(j,0); }
  let reach_m = 100.0*pow(ji/100.0,0.879464149)/(100.0/reach-slope);
  let ratio = max(boundary/reach_m,0.75);
  let threshold = ratio*boundary;
  var mapped = m;
  if (ratio<1.0 && m>threshold) {
    let offset = reach_m-threshold;
    let scale = offset/(offset/(boundary-threshold)-1.0);
    mapped = threshold+(m-threshold)/(1.0+(m-threshold)/scale);
  }
  return vec2f(ji+mapped*slope,mapped);
}

fn aces_direct(rgb: vec3f, p3: bool) -> vec3f {
  // Rec.709 D65 -> AP1 (Bradford) -> AP0. Clamp in AP1 as in the CTL.
  let ap1 = mat3x3f(0.613097402,0.070193722,0.020615593,
    0.339523146,0.916353879,0.109569773,0.047379451,0.013452398,0.869814634)*rgb;
  let ap0 = mat3x3f(0.695452241,0.044794563,-0.005525883,
    0.140678696,0.859671118,0.004025210,0.163869062,0.095534318,1.001500672)*clamp(ap1,vec3f(0),vec3f(1024));
  let lms = mat3x3f(0.445181042,0.123734146,0.0117007261,
    0.34964928,0.613643706,0.0280607939,-0.00112973328,0.0563228093,0.753939092)*ap0;
  let fl = pow(abs(lms),vec3f(0.42));
  let aab = mat3x3f(20.2588081,15480,1720,10.1294041,-16887.2734,1720,
    0.506470203,1407.27271,-3440)*(sign(lms)*fl/(27.13+fl));
  if (aab.x<=0.0) { return vec3f(0); }
  let j = 100.0*pow(aab.x,1.13705599);
  let m = length(aab.yz);
  var angle = 0.0;
  if (aab.y!=0.0) { angle = atan2(aab.z,aab.y); }
  let h = fract(degrees(angle)/360.0)*360.0;
  let i = u32(h)+364u;
  let reach = mix(aces_tables[i].x,aces_tables[i+1u].x,fract(h));
  let c = cos(angle);
  let s = sin(angle);

  // ACES 2 100 cd/m² tone scale in the JMh appearance model.
  let a = 0.0323680267*pow(j/100.0,0.879464149);
  let y = pow(27.13*a/(1.0-a),1.0/0.42);
  let f = 1.04710376*pow(y/(y+0.730092137),1.15);
  let fy = pow(0.793700572*f*f/(f+0.04),0.42);
  let nj = pow(fy/(27.13+fy)*30.8946857,1.13705599);
  let sn = max(0.0,1.0-nj);
  let norm = dot(vec3f(c,2*c*c-1,4*c*c*c-3*c),vec3f(11.3413216,16.4698636,7.88421822))
    +dot(vec3f(s,2*c*s,3*s-4*s*s*s),vec3f(14.6651879,-6.37257804,9.19412771))+77.1330515;
  let bound = pow(nj,0.879464149)*reach/norm;
  let mc = m*pow(100.0*nj/j,0.879464149)/norm;
  let expanded = bound-aces_toe(bound-mc,bound-0.001,sn*1.3,sqrt(nj*nj+0.005));
  let compressed = aces_toe(expanded,bound,nj*2.4,sn)*norm;
  let jm = aces_gamut(100.0*nj,compressed,h,reach);

  let response = mat3x3f(0.0323680304,0.0323680304,0.0323680304,
    2.07657631e-5,-4.10250432e-5,-1.01296409e-5,1.3260621e-5,-1.20174373e-5,-0.000290076074)
    *vec3f(pow(jm.x/100.0,0.879464149),jm.y*c,jm.y*s);
  let r = min(abs(response),vec3f(0.99));
  let cones = sign(response)*pow(27.13*r/(1.0-r),vec3f(1.0/0.42));
  var out_rgb = mat3x3f(7.45048428,-1.47506738,0.0106288651,-6.13018274,
    3.11835718,-0.3185727,-0.0603808463,-0.383369029,1.56786489)*cones;
  if (p3) {
    out_rgb = mat3x3f(5.86586046,-1.17879081,0.0301606376,-4.4882164,
      2.81135964,-0.16902554,-0.117723353,-0.372647762,1.39878595)*cones;
  }
  return srgb_encode(saturate(out_rgb));
}

fn aces_output(rgb: vec3f, p3: bool) -> vec3f {
  // Neutral JMh reduces exactly to the Academy tone scale. Evaluating it
  // directly avoids half-float ripples in the log slope and undefined hue.
  if (rgb.r==rgb.g && rgb.g==rgb.b) {
    let f = 1.04710376*pow(rgb.r/(rgb.r+0.730092137),1.15);
    return srgb_encode(vec3f(min(1.0,f*f/(f+0.04))));
  }
  if (all(rgb<vec3f(1.0))) {
    let pos = sqrt(rgb)*64.0;
    if (textureLoad(aces_cube,vec3i(pos),0).w==0.0) {
      return textureSampleLevel(aces_cube,aces_sampler,(pos+0.5)/65.0,0.0).rgb;
    }
  }
  return aces_direct(rgb,p3);
}

// ColourLinear adapter for the equal-energy XYZ producer. M709^-1 times
// Bradford^-1 diag(Bradford D65 / Bradford E) Bradford, CSS Color 4 §19.
// Survey channels already have a false-colour RGB assignment, so applying
// this to the existing three filter fluxes would white-balance them twice.
fn xyz_e_to_rec709(xyz: vec3f) -> vec3f {
  return mat3x3f(3.14665765,-0.99552161,0.0635948,-1.66646375,1.95575673,-0.21456322,
    -0.4801939,0.03976487,1.15096842)*xyz;
}
