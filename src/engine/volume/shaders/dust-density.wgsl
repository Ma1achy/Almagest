// The dust density function rho_dust(world; footprint): the one source of
// dust for the march. CPU twin: makers/galaxy/physics/dust/density.ts (keep both in step).
// #import ./dust-field.wgsl
//
//   dust_smooth(world)                  rho_smooth, tau_V per scene unit
//   dust_density(world, footprint)      (rho_smooth, rho_residual, s2): diffuse dust
//   dust_clumped(world, footprint)      (mean, residual, s2): clumped molecular dust,
//                                       named clouds included in the mean
//   dust_gain(world)                    the octaves' Mach gain at a point
//   dust_field_band(world, fine, coarse)  product of the octaves resolved at
//                                       `fine` but not at `coarse` (unit mean;
//                                       F(fp) = band(fp, l) band(l, inf))
//   dust_s2_band(world, fine, coarse)   their log-density variance
//   H-alpha (both j_gas channels) uses units of 10^41 erg/s
//   to fit f32. Apply the scale in the host flux conversion.
//   gas_emission(world, footprint)      (j_gas smooth, j_gas residual,
//                                       j_young smooth, j_young residual)
// Pass DUST_BAND_TOP as `coarse` for the top of the field.
//
// rho_smooth = sum_p map_p(R, phi) vertical_p(z - z0) bubble: deterministic,
// no noise, two bilinear map reads. rho_residual = rho_smooth (F - 1), with F
// the unit-mean octave field whose total log variance is the local
// mass-weighted ln(1 + b^2 M^2) of the phases; E[F] = 1 so the split is
// unbiased. s2 is the log-density variance of the octaves the footprint
// leaves out (the march's clumping closure owns it).
//
// Host contract, besides dust-field.wgsl's (u_dust_field, dust_tile, dust_shear):
//   u_gas: GasMapParams
//   fn gas_map(i: vec2i) -> vec4f   textureLoad of the geom.z x geom.w face-on map
//                                   (x radial, y azimuth): tau_V of H2, cold
//                                   HI, warm HI, lifted
//   fn gas_aux(i: vec2i) -> vec4f   same grid: x mid-plane z (scene units),
//                                   y source of the diffuse ionised
//                                   layer, z young-star weight (both unit
//                                   integral, per scene unit^2),
//                                   w clumped molecular tau_V (face-on)
//   fn gas_cloud(i: i32) -> vec4f   row i of the named-cloud buffer (named-clouds.ts,
//                                   gas-maps.ts packClouds): 4 rows per cloud, count
//                                   u_gas.clouds.x; [4k] centre xyz, w dust mass
//                                   (tau_V scene unit^2); [4k+1..3] unit axis xyz,
//                                   w sigma, major (largest sigma) first
// Bilinear filtering is done here (textureLoad), so the CPU twin matches.

const GAS_TABLE: i32 = 64;
const DUST_BAND_TOP: f32 = 1e30;
const DUST_FIELD_VARIANCE: f32 = 3.61000000;  // density.ts FIELD_VARIANCE
const DUST_GAIN_MAX: f32 = 1.00745973;  // density.ts GAIN_MAX

struct GasMapParams {
  geom: vec4f,      // x rMin (scene units), y ln(rMax / rMin), zw map size (radial rows, azimuth columns)
  bubble0: vec4f,   // xyz centre, w in-plane radius
  bubble1: vec4f,   // x north, y south, z shell, w on (> 0)
  misc: vec4f,      // x lifted scale height, y driving b, z DIG scale height (scene units), w DIG fraction
  // Per radial row: [2 k] rms heights of H2, cold HI, warm HI; [2 k + 1]
  // their log-density variance ln(1 + b^2 M^2), and the lifted gas's.
  rows: array<vec4f, 128>,  // [2 k].w: arm phase (rad) of the rows' frame
  clouds: vec4f,    // x named clouds in gas_cloud, y H-alpha of the disc (10^41 erg/s)
}

fn gas_bilinear_map(u: f32, v: f32) -> vec4f {
  let n_r = i32(u_gas.geom.z);
  let n_phi = i32(u_gas.geom.w);
  let x = clamp(u * f32(n_r) - 0.5, 0.0, f32(n_r - 1));
  let y = v * f32(n_phi) - 0.5;
  let i = min(i32(floor(x)), n_r - 2);
  let jf = floor(y);
  let fx = x - f32(i);
  let fy = y - jf;
  let j0 = ((i32(jf) % n_phi) + n_phi) % n_phi;
  let j1 = (j0 + 1) % n_phi;
  let a = mix(gas_map(vec2i(i, j0)), gas_map(vec2i(i, j1)), fy);
  let b = mix(gas_map(vec2i(i + 1, j0)), gas_map(vec2i(i + 1, j1)), fy);
  return mix(a, b, fx);
}

fn gas_bilinear_aux(u: f32, v: f32) -> vec4f {
  let n_r = i32(u_gas.geom.z);
  let n_phi = i32(u_gas.geom.w);
  let x = clamp(u * f32(n_r) - 0.5, 0.0, f32(n_r - 1));
  let y = v * f32(n_phi) - 0.5;
  let i = min(i32(floor(x)), n_r - 2);
  let jf = floor(y);
  let fx = x - f32(i);
  let fy = y - jf;
  let j0 = ((i32(jf) % n_phi) + n_phi) % n_phi;
  let j1 = (j0 + 1) % n_phi;
  let a = mix(gas_aux(vec2i(i, j0)), gas_aux(vec2i(i, j1)), fy);
  let b = mix(gas_aux(vec2i(i + 1, j0)), gas_aux(vec2i(i + 1, j1)), fy);
  return mix(a, b, fx);
}

fn gas_row(u: f32, k: i32) -> vec4f {
  let x = clamp(u * f32(GAS_TABLE) - 0.5, 0.0, f32(GAS_TABLE - 1));
  let i = min(i32(floor(x)), GAS_TABLE - 2);
  return mix(u_gas.rows[2 * i + k], u_gas.rows[2 * (i + 1) + k], x - f32(i));
}

fn gas_bubble(p: vec3f) -> f32 {
  if (u_gas.bubble1.w <= 0.0) { return 1.0; }
  let c = u_gas.bubble0;
  let dz = p.z - c.z;
  let d = length(vec2f(length(p.xy - c.xy) / c.w, dz / select(u_gas.bubble1.y, u_gas.bubble1.x, dz > 0.0)));
  if (d == 0.0) { return 0.0; }
  let offset = distance(p, c.xyz) * (1.0 - 1.0 / d);
  let half_width = 0.5 * u_gas.bubble1.z;
  return smoothstep(-half_width, half_width, offset);
}

struct DustPhases {
  rho: vec4f,       // per phase (H2, cold HI, warm HI, lifted), tau_V per scene unit
  variance: vec4f,  // per phase ln(1 + b^2 M^2)
  hii: f32,         // H-alpha of H II regions, 10^41 erg/s per scene unit^3
  dig: f32,         // H-alpha of diffuse ionised gas
  young: f32,       // young-star weight per scene unit^3
  clumped: f32,     // clumped molecular dust, tau_V per scene unit (mean)
  height: f32,      // above the warped midplane, scene units
}

fn dust_phases(p: vec3f) -> DustPhases {
  let r = length(p.xy);
  let u = log(max(r, 1e-9) / u_gas.geom.x) / u_gas.geom.y;
  // Rows are stored in the arm's frame (gas-maps.ts): row w is the arm phase.
  let hr = gas_row(u, 0);
  let turns = (atan2(p.y, p.x) - hr.w) / 6.283185307;
  let v = turns - floor(turns);
  let aux = gas_bilinear_aux(u, v);
  let dz = p.z - aux.x;
  let h = max(hr.xyz, vec3f(1e-9));
  // Nothing beyond the outermost row.
  let edge = clamp((1.0 - u) * u_gas.geom.z, 0.0, 1.0);
  let m = gas_bilinear_map(u, v);
  let g = exp(-0.5 * (dz / h) * (dz / h)) / (2.506628275 * h);
  // sech² dust layers, same unit integral and rms as the emitting gas.
  let rate = vec3f(1.813799364) / h;
  let e = exp(-abs(dz) * rate);
  let layer = rate * e / ((1.0 + e) * (1.0 + e));
  let he = u_gas.misc.x;
  let hd = u_gas.misc.z;
  let b = gas_bubble(p) * edge;
  var res: DustPhases;
  res.rho = vec4f(m.xyz * layer, m.w * exp(-abs(dz) / he) / (2.0 * he)) * b;
  res.variance = gas_row(u, 1);
  res.hii = aux.z * u_gas.clouds.y * (1.0 - u_gas.misc.w) * g.x * edge;
  res.dig = aux.y * u_gas.clouds.y * u_gas.misc.w * edge * exp(-abs(dz) / hd) / (2.0 * hd);
  res.young = aux.z * g.x * edge;
  res.clumped = aux.w * layer.x * b;
  res.height = dz;
  return res;
}

fn dust_smooth(p: vec3f) -> f32 {
  let d = dust_phases(p).rho;
  return d.x + d.y + d.z + d.w;
}

fn dust_gain_of(ph: DustPhases) -> f32 {
  let total = ph.rho.x + ph.rho.y + ph.rho.z + ph.rho.w;
  if (total <= 0.0) { return 0.0; }
  return min(DUST_GAIN_MAX, sqrt(dot(ph.rho, ph.variance) / total / DUST_FIELD_VARIANCE)) * u_dust_field.shape.x;
}

fn dust_gain(world: vec3f) -> f32 {
  return dust_gain_of(dust_phases(world));
}

fn dust_octave_width(frame_w: f32, k: u32, f: f32, frequency: f32) -> f32 {
  return f / u_dust_field.scale.x * max(frame_w, u_dust_field.scale.w * DUST_BAND[k].x) * frequency;
}

// These bands read a tiled texture at galaxy coordinates: their hosts anchor at the centre.
fn dust_field_band_g(world: vec3f, gain: f32, fine: f32, coarse: f32) -> f32 {
  if (gain <= 0.0) { return 1.0; }
  let frame = dust_frame(world);
  let scale = u_dust_field.scale;
  let q = frame.xyz / scale.x;
  let uv = 0.5 * q.xy;
  let warp = 0.33 * (
    sin(vec3f(0.51, 1.87, 1.32) * uv.x + vec3f(1.73, -0.43, 1.47) * uv.y) +
    sin(vec3f(-1.13, 2.17, 1.57) * uv.x + vec3f(2.31, 1.37, -1.11) * uv.y) +
    sin(vec3f(1.67, 0.79, 0.53) * uv.x + vec3f(1.06, -1.89, 2.07) * uv.y));
  var density = 1.0;
  var frequency = 1.0;
  for (var k = 0u; k < 12u; k++) {
    let band = DUST_BAND[k];
    let width = dust_octave_width(frame.w, k, fine, frequency);
    if (width < 0.5 && !(dust_octave_width(frame.w, k, coarse, frequency) < 0.5)) {
      let sigma = band.z * gain;
      let pos = vec3f(q.xy, q.z * band.x) + warp / frequency;
      let uvw = (DUST_ROT[k] * pos) * (frequency / DUST_TILE_SPAN) + dust_octave_offset(f32(k)) + u_dust_field.phase.xyz;
      let lod = log2(width * DUST_TILE_N / DUST_TILE_SPAN);
      let t = dust_tile(uvw, max(max(0.0, lod), 3.0 * lod - 6.0));
      let w = clamp((sigma - 0.36) * 5.0, 0.0, 2.0);
      let fine2 = mix(t.z, t.w, clamp(u_dust_field.shape.z - 1.0, 0.0, 1.0));
      let d = mix(mix(t.x, t.y, min(w, 1.0)), fine2, max(w - 1.0, 0.0));
      density *= 1.0 + min(sigma / 0.36, 1.0) * (d - 1.0);
    }
    frequency *= scale.y * band.y;
  }
  return density;
}

fn dust_field_band(world: vec3f, fine: f32, coarse: f32) -> f32 {
  return dust_field_band_g(world, dust_gain(world), fine, coarse);
}

fn dust_s2_band_g(world: vec3f, gain: f32, fine: f32, coarse: f32) -> f32 {
  let frame_w = dust_frame(world).w;
  var s2 = 0.0;
  var frequency = 1.0;
  for (var k = 0u; k < 12u; k++) {
    if (dust_octave_width(frame_w, k, fine, frequency) < 0.5 && !(dust_octave_width(frame_w, k, coarse, frequency) < 0.5)) {
      let s = DUST_BAND[k].z * gain;
      s2 += s * s;
    }
    frequency *= u_dust_field.scale.y * DUST_BAND[k].y;
  }
  return s2;
}

fn dust_s2_band(world: vec3f, fine: f32, coarse: f32) -> f32 {
  return dust_s2_band_g(world, dust_gain(world), fine, coarse);
}

fn dust_density(world: vec3f, footprint: f32) -> vec3f {
  let ph = dust_phases(world);
  let rho_s = ph.rho.x + ph.rho.y + ph.rho.z + ph.rho.w;
  if (rho_s <= 0.0) { return vec3f(0.0); }
  let gain = dust_gain_of(ph);
  let f = dust_field_band_g(world, gain, footprint, DUST_BAND_TOP);
  return vec3f(rho_s, rho_s * (f - 1.0), dust_s2_band_g(world, gain, 0.0, footprint));
}

// Clumped molecular dust: (mean, resolved residual, s2). Its log variance
// is the molecular ln(1 + b^2 M^2); s2 holds the octaves below the
// footprint plus the excess the tile cannot carry (closure applies it).
// Named clouds (density.ts cloudDensity): Gaussian ellipsoids broadened by
// the footprint, so an unresolved cloud keeps its mass.
fn dust_clouds(world: vec3f, footprint: f32) -> f32 {
  let f2 = footprint * footprint;
  var rho = 0.0;
  let n = i32(u_gas.clouds.x);
  for (var k = 0; k < n; k++) {
    let c = gas_cloud(4 * k);
    let d = world - c.xyz;
    let major = gas_cloud(4 * k + 1);
    if (dot(d, d) > 25.0 * (major.w * major.w + f2)) { continue; }
    var q = 0.0;
    var norm = 15.749609945;  // (2 pi)^1.5
    for (var a = 1; a <= 3; a++) {
      let ax = gas_cloud(4 * k + a);
      let s2 = ax.w * ax.w + f2;
      let x = dot(d, ax.xyz);
      q += x * x / s2;
      norm *= sqrt(s2);
    }
    rho += c.w * exp(-0.5 * q) / norm;
  }
  return rho;
}

fn dust_clumped(world: vec3f, footprint: f32) -> vec3f {
  let ph = dust_phases(world);
  let mean = ph.clumped + dust_clouds(world, footprint);
  if (mean <= 0.0) { return vec3f(0.0); }
  let want = ph.variance.x;
  let gain = min(DUST_GAIN_MAX, sqrt(want / DUST_FIELD_VARIANCE)) * u_dust_field.shape.x;
  let f = dust_field_band_g(world, gain, footprint, DUST_BAND_TOP);
  let excess = max(0.0, want - gain * gain * DUST_FIELD_VARIANCE);
  return vec3f(mean, mean * (f - 1.0), dust_s2_band_g(world, gain, 0.0, footprint) + excess);
}

fn gas_emission(world: vec3f, footprint: f32) -> vec4f {
  let ph = dust_phases(world);
  let f = dust_field_band_g(world, dust_gain_of(ph), footprint, DUST_BAND_TOP) - 1.0;
  return vec4f(ph.hii + ph.dig, ph.hii * f, ph.young, ph.young * f);
}
