// #import ./config.wgsl
// #import ./relief.wgsl
// #import ./fog.wgsl
// #import ./sunvol.wgsl
// #import ../march/air.wgsl
// source: cloud/planet-clouds-4 render.rs (Scene::ground), evaluated on solved 4-band air.wgsl

struct SurfSample {
  hM: f32,
  rough: f32,
  rain: f32,
  tsK: f32,
  ulE: f32,
  ulN: f32,
}

fn surfaceMissing(base: u32) -> bool {
  let surface = cl_u4(base, 122u);
  return surface.w == 0u || surface.x == 0u || surface.y == 0u;
}

fn surf_read(base: u32, up: vec3f) -> SurfSample {
  let sf = cl_u4(base, 122u);
  let w = sf.x;
  let h = sf.y;
  let d = cl_on_body(base, up);
  let x = (atan2(d.y, d.x) * (180.0 / CLOUD_PI) + 180.0) / 360.0 * f32(w) - 0.5;
  let y = (90.0 - asin(clamp(d.z, -1.0, 1.0)) * (180.0 / CLOUD_PI)) / 180.0 * f32(h) - 0.5;
  let fi = floor(x);
  let fj = floor(y);
  let fx = x - fi;
  let fy = y - fj;
  let wi = i32(w);
  let hi = i32(h);
  let i0 = u32(((i32(fi) % wi) + wi) % wi);
  let i1 = u32((((i32(fi) + 1) % wi) + wi) % wi);
  let j0 = u32(clamp(i32(fj), 0, hi - 1));
  let j1 = u32(clamp(i32(fj) + 1, 0, hi - 1));
  let sBase = sf.z;
  let o00 = sBase + (j0 * w + i0) * 6u;
  let o10 = sBase + (j0 * w + i1) * 6u;
  let o01 = sBase + (j1 * w + i0) * 6u;
  let o11 = sBase + (j1 * w + i1) * 6u;
  var vals: array<f32, 6>;
  for (var k = 0u; k < 6u; k++) {
    vals[k] = mix(
      mix(cl_field(o00 + k), cl_field(o10 + k), fx),
      mix(cl_field(o01 + k), cl_field(o11 + k), fx),
      fy,
    );
  }
  return SurfSample(vals[0], vals[1], vals[2], vals[3], vals[4], vals[5]);
}

fn surf_lerp(x: vec4f, l: f32) -> f32 {
  var q = array<f32, 4>(0.40, 0.50, 0.60, 0.70);
  let i = select(select(2u, 1u, l < 0.6), 0u, l < 0.5);
  return x[i] + (x[i + 1u] - x[i]) * clamp((l - q[i]) / 0.1, -0.2, 1.0);
}

fn ground_shade4(airBase: u32, base: u32, p: vec3f, dLocal: vec3f, foot: f32) -> vec4f {
  let n0 = cl_up(base, p);
  let sf = surf_read(base, n0);
  let v = -dLocal;
  let mv = max(dot(n0, v), 0.02);
  let pk = cl_v4(base, 6u).xyz + rel_dp_from_up(base, n0);
  let n1 = cl_fbm(pk, 60.0, 0.05, foot, 0.55, 301u);
  let n2 = cl_fbm(pk, 9.0, 0.05, foot, 0.4, 311u);
  let real = rel_ground(base, n0, foot * 0.7);
  let lit = select(1.0, rel_lit(base, p + n0 * 0.004), real.hit);
  var h = select(sf.hM, real.z * 1000.0, real.hit);
  if (!real.hit && abs(sf.hM) < 700.0) {
    h += 90.0 * n1 * (1.0 - abs(sf.hM) / 700.0);
  }
  let ts_ = sf.tsK;
  let tl = ts_ - 6.5e-3 * max(h, 0.0);
  let rain = max(sf.rain * (1.0 + 0.25 * n1), 0.2);
  let drawClouds = cl_flags(base).y != 0u;
  let hasFog = cl_u4(base, 54u).w != 0u;
  let fogTau = select(0.0, fog_star(base, p + n0 * 0.002, foot, 0.5), hasFog);
  let lamps = airU32(airBase + AIR_H_SUN_COUNT);
  var res = vec4f(0.0);

  if (h > 0.0) {
    let snow = cl_sm(272.5, 266.0, tl + 2.0 * n1);
    let green = cl_sm(0.30, 1.0, rain) * cl_sm(268.0, 280.0, tl);
    let trees = green * cl_sm(0.8, 2.0, rain + 0.3 * n2);
    let ea = cl_east(base, n0);
    let no = cross(n0, ea);
    var nn = n0;
    var bare = 0.0;
    var open = 1.0;
    if (real.hit) {
      nn = real.n;
      bare = cl_sm(0.55, 1.0, real.slope + 0.25 * n2) + 0.5 * real.mat.y;
      open = 0.55 + 0.45 * dot(real.n, n0);
    } else {
      let e = 25.0 / cl_r(base);
      let sx = (surf_read(base, normalize(n0 + ea * e)).hM - surf_read(base, normalize(n0 - ea * e)).hM) / 50e3;
      let sy = (surf_read(base, normalize(n0 + no * e)).hM - surf_read(base, normalize(n0 - no * e)).hM) / 50e3;
      let rough = min(sf.rough, 1.0) * 0.16;
      nn = normalize(
        n0 + ea * (-sx * 3.0 + rough * cl_noise(pk / 14.0, 330u))
          + no * (-sy * 3.0 + rough * cl_noise(pk / 14.0, 331u)),
      );
    }
    var al4 = vec4f(0.0);
    for (var l = 0u; l < 4u; l++) {
      let lm = airWord(airBase + AIR_H_LAM + l);
      let soil = surf_lerp(vec4f(0.085, 0.165, 0.30, 0.36), lm) * (1.0 + 0.10 * n1 + 0.06 * n2);
      let gp = exp(-pow((lm - 0.552) / 0.03, 2.0));
      let grass = surf_lerp(vec4f(0.030, 0.060, 0.065, 0.10), lm) * (1.0 + 0.15 * n2) + 0.035 * gp;
      let tree = surf_lerp(vec4f(0.018, 0.026, 0.026, 0.055), lm) + 0.018 * gp;
      let g0 = mix(mix(soil, grass, green), tree, trees * (1.0 - bare));
      let g = mix(g0, surf_lerp(vec4f(0.10, 0.125, 0.15, 0.17), lm) * (1.0 + 0.2 * n2), min(bare, 1.0) * 0.8);
      al4[l] = mix(g, surf_lerp(vec4f(0.80, 0.82, 0.80, 0.77), lm), snow);
    }
    for (var li = 0u; li < lamps; li++) {
      let sun = airBase + airU32(airBase + AIR_H_OFF_SUNS) + li * AIR_SUN_WORDS;
      let sLocal = airV3(sun);
      let sunE = airV4(sun + 4u);
      let mu0 = dot(n0, sLocal);
      var ts = fogTau;
      if (mu0 > -0.12 && drawClouds) {
        ts += cloud_walk(base, CloudWalk(p + n0 * 0.01, sLocal, foot, 12u, min(0.12 + foot * 0.02, 1.0), 0.5, 4u, WALK_SOFT));
      }
      let sun4 = airLit(airBase, 20.0, mu0) * sunE;
      let dif4 = airGroundSky(airBase, mu0) * sunE;
      let thru = 1.0 / (1.0 + 0.105 * ts * max(mu0, 0.1));
      let m = max(dot(nn, sLocal), 0.0) * cl_sm(-0.02, 0.06, mu0) * lit;
      res += al4 / CLOUD_PI * (sun4 * (m * thru) + dif4 * (open * (0.35 + 0.65 * thru)));
    }
  } else {
    let ice = cl_sm(263.0, 259.5, ts_ + 1.2 * n1 + 0.8 * n2);
    let depth = -h;
    let shallow = exp(-depth / 25.0);
    let w = clamp(length(vec2f(sf.ulE, sf.ulN)), 1.5, 16.0) * (1.0 + 0.12 * n1);
    let m2 = 0.003 + 0.00512 * w;
    let foam = min(2.95e-6 * pow(w, 3.52), 0.05) * 0.5;
    let omv = 1.0 - mv;
    let omv5 = omv * omv * omv * omv * omv;
    let fs = 0.02 + 0.98 * omv5 / (1.0 + 22.0 * m2 * omv);
    var wat4 = vec4f(0.0);
    var ice4 = vec4f(0.0);
    for (var l = 0u; l < 4u; l++) {
      let lm = airWord(airBase + AIR_H_LAM + l);
      let deep = surf_lerp(vec4f(0.050, 0.022, 0.0025, 0.0004), lm);
      let turq = surf_lerp(vec4f(0.10, 0.20, 0.10, 0.03), lm);
      wat4[l] = mix(deep, turq, shallow * 0.7) + foam;
      ice4[l] = surf_lerp(vec4f(0.62, 0.66, 0.60, 0.50), lm);
    }
    for (var li = 0u; li < lamps; li++) {
      let sun = airBase + airU32(airBase + AIR_H_OFF_SUNS) + li * AIR_SUN_WORDS;
      let sLocal = airV3(sun);
      let sunE = airV4(sun + 4u);
      let mu0 = dot(n0, sLocal);
      var ts = fogTau;
      if (mu0 > -0.12 && drawClouds) {
        ts += cloud_walk(base, CloudWalk(p + n0 * 0.01, sLocal, foot, 12u, min(0.12 + foot * 0.02, 1.0), 0.5, 4u, WALK_SOFT));
      }
      let sun4 = airLit(airBase, 20.0, mu0) * sunE;
      let dif4 = airGroundSky(airBase, mu0) * sunE;
      let skyJ4 = max(airHarmonic(airHarmonics(airBase, 20.0, mu0), 0u), vec4f(0.0)) * sunE;
      let thru = 1.0 / (1.0 + 0.105 * ts * max(mu0, 0.1));
      let beam = exp(-ts * 0.55);
      let mv0 = max(mu0, 0.0);
      let hv = normalize(v + sLocal);
      let cb = max(dot(hv, n0), 1e-3);
      let ci = clamp(dot(hv, v), 0.0, 1.0);
      let omc = max(1.0 - ci, 0.0);
      let fr = 0.02 + 0.98 * omc * omc * omc * omc * omc;
      let pr = exp(-min(((1.0 - cb * cb) / (cb * cb)) / m2, 40.0)) / (CLOUD_PI * m2);
      let cb2 = cb * cb;
      let gl = select(0.0, fr * pr / (4.0 * (mv + 0.03) * cb2 * cb2), mu0 > 0.0);
      let upLight = sun4 * (mv0 * thru) + dif4 * (0.35 + 0.65 * thru);
      let sea = wat4 / CLOUD_PI * upLight + sun4 * (beam * gl) + skyJ4 * (fs * 1.4 * (0.3 + 0.7 * thru));
      res += mix(sea, ice4 / CLOUD_PI * upLight, ice);
    }
  }
  return res;
}
