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

fn aces_intersect(j: f32, m: f32, focus: f32, gain: f32, j_max: f32) -> f32 {
  let scaled = m/gain;
  let a = scaled/focus;
  let b = select(1.0+scaled+j_max*a,1.0-scaled,j<focus);
  let c = select(j_max*scaled+j,j,j<focus);
  let det = b*b + select(-4.0,4.0,j<focus)*a*c;
  return 2.0*c/(b+sqrt(max(det,0.0)));
}

fn aces_gamut(j: f32, m: f32, h: f32, reach: f32, hdr: bool, j_max: f32, base: u32) -> vec2f {
  if (m<=0.0 || j>=j_max) { return vec2f(j,0); }
  // The cusp table has knots at primary and secondary hues, so unlike
  // the reach table its samples are not uniformly spaced in degrees.
  var lo = 0u;
  var hi = 362u;
  while (hi-lo>1u) {
    let mid = (lo+hi)/2u;
    if (aces_tables[base+mid].w<h) { lo=mid; } else { hi=mid; }
  }
  let a = aces_tables[base+lo];
  let b = aces_tables[base+hi];
  let cusp = mix(a.xyz,b.xyz,(h-a.w)/(b.w-a.w));
  let focus = mix(cusp.x,select(34.096539,46.465145,hdr),min(1.0,1.3-cusp.x/j_max));
  let thr = mix(cusp.x,j_max,0.3);
  let g = max(0.0,log((j_max-thr)/max(0.0001,j_max-j))/log(10.0));
  let gain = select(135.0,4488.73096,hdr)*(1.0+g*g);
  let ji = aces_intersect(j,m,focus,gain,j_max);
  let jc = aces_intersect(cusp.x,cusp.y,focus,gain,j_max);
  let slope = select(j_max-ji,ji,ji<focus)*(ji-focus)/(focus*gain);
  let lower = jc*pow(ji/jc,select(0.877192974,0.78125,hdr))/(cusp.x/cusp.y-slope);
  let upper = cusp.y*(j_max-jc)*pow(max(0.0,j_max-ji)/(j_max-jc),cusp.z)/(slope*cusp.y+j_max-cusp.x);
  let s = 0.12*cusp.y;
  let t = max(s-abs(lower-upper),0.0)/s;
  let boundary = min(lower,upper)-t*t*t*s/6.0;
  if (boundary<=0.0) { return vec2f(j,0); }
  let reach_m = j_max*pow(ji/j_max,0.879464149)/(j_max/reach-slope);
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

// Output in units of 100 cd/m². The second parameter set is the same
// OCIO fixed function at the ST 2084 mastering ceiling (10,000 cd/m²).
fn aces_linear(rgb: vec3f, p3: bool, hdr: bool) -> vec3f {
  let base = select(0u,726u,hdr);
  let j_max = select(100.0,738.885803,hdr);
  // Rec.709 D65 -> AP1 (Bradford) -> AP0. Clamp in AP1 as in the CTL.
  let ap1 = mat3x3f(0.613097402,0.070193722,0.020615593,
    0.339523146,0.916353879,0.109569773,0.047379451,0.013452398,0.869814634)*rgb;
  let ap0 = mat3x3f(0.695452241,0.044794563,-0.005525883,
    0.140678696,0.859671118,0.004025210,0.163869062,0.095534318,1.001500672)*clamp(ap1,vec3f(0),vec3f(select(1024.0,7168.0,hdr)));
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
  let i = base+u32(h)+364u;
  let reach = mix(aces_tables[i].x,aces_tables[i+1u].x,fract(h));
  let c = cos(angle);
  let s = sin(angle);

  // ACES 2 tone scale in the JMh appearance model.
  let a = 0.0323680267*pow(j/100.0,0.879464149);
  let y = pow(27.13*a/(1.0-a),1.0/0.42);
  let f = select(1.04710376,105.145668,hdr)*pow(y/(y+select(0.730092137,31.4576246,hdr)),1.15);
  let fy = pow(0.793700572*f*f/(f+0.04),0.42);
  let jt = 100.0*pow(fy/(27.13+fy)*30.8946857,1.13705599);
  let nj = jt/j_max;
  let sn = max(0.0,1.0-nj);
  let norm = select(1.0,423.25114074/77.13305155,hdr)*(dot(vec3f(c,2*c*c-1,4*c*c*c-3*c),vec3f(11.3413216,16.4698636,7.88421822))
    +dot(vec3f(s,2*c*s,3*s-4*s*s*s),vec3f(14.6651879,-6.37257804,9.19412771))+77.1330515);
  let bound = pow(nj,0.879464149)*reach/norm;
  let mc = m*pow(jt/j,0.879464149)/norm;
  let expanded = bound-aces_toe(bound-mc,bound-0.001,sn*select(1.3,0.2,hdr),sqrt(nj*nj+select(0.005,0.00005,hdr)));
  let compressed = aces_toe(expanded,bound,nj*select(2.4,18.24,hdr),sn)*norm;
  let jm = aces_gamut(jt,compressed,h,reach,hdr,j_max,base);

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
  return clamp(out_rgb,vec3f(0),vec3f(select(1.0,100.0,hdr)));
}

fn aces_output(rgb: vec3f, p3: bool) -> vec3f {
  // Neutral JMh reduces exactly to the Academy tone scale. Evaluating it
  // directly avoids half-float ripples in the log slope and undefined hue.
  if (rgb.r==rgb.g && rgb.g==rgb.b) {
    // The neutral LMS response includes the model's F_L viewing factor.
    let y = 0.793700572*rgb.r;
    let f = 1.04710376*pow(y/(y+0.730092137),1.15);
    return srgb_encode(vec3f(min(1.0,f*f/(f+0.04))));
  }
  if (all(rgb<vec3f(1.0))) {
    let pos = sqrt(rgb)*64.0;
    if (textureLoad(aces_cube,vec3i(pos),0).w==0.0) {
      return textureSampleLevel(aces_cube,aces_sampler,(pos+0.5)/65.0,0.0).rgb;
    }
  }
  return srgb_encode(aces_linear(rgb,p3,false));
}

// ColourLinear adapter for the equal-energy XYZ producer. M709^-1 times
// Bradford^-1 diag(Bradford D65 / Bradford E) Bradford, CSS Color 4 §19.
// Survey channels already have a false-colour RGB assignment, so applying
// this to the existing three filter fluxes would white-balance them twice.
fn xyz_e_to_rec709(xyz: vec3f) -> vec3f {
  return mat3x3f(3.14665765,-0.99552161,0.0635948,-1.66646375,1.95575673,-0.21456322,
    -0.4801939,0.03976487,1.15096842)*xyz;
}

// ITU-R BT.2100 ST 2084 inverse EOTF. Only valid on a confirmed PQ target.
fn encode_pq(nits: vec3f) -> vec3f {
  let p = pow(saturate(nits/10000.0),vec3f(2610.0/16384.0));
  return pow((3424.0/4096.0+(2413.0/128.0)*p)/(1.0+(2392.0/128.0)*p),vec3f(2523.0/32.0));
}

fn hdr_output(rgb: vec3f, p3: bool, pq: bool) -> vec3f {
  var nits: vec3f;
  if (rgb.r==rgb.g && rgb.g==rgb.b) {
    let y = 0.793700572*rgb.r;
    let f = 105.145668*pow(y/(y+31.4576246),1.15);
    nits = vec3f(min(10000.0,100.0*f*f/(f+0.04)));
  } else {
    nits = 100.0*aces_linear(rgb,p3,true);
  }
  if (pq) {
    // D65 P3 limiting primaries to the BT.2020 container (BT.2100 Table 2).
    let rec2020 = mat3x3f(0.75383303,0.04574385,-0.00121034,
      0.19859737,0.94177722,0.01760172,0.0475696,0.01247893,0.98360862)*nits;
    return encode_pq(rec2020);
  }
  // ITU-R BT.2408 §2.1 reference white. Extended canvas codes retain
  // the sRGB transfer above 1. The compositor knows the actual headroom.
  return srgb_encode(nits/203.0);
}
