// source: e0d9805e3 starlight-table.wgsl: the light of a galaxy's stars after its mean dust, by arm phase, log radius and height above the dust plane.
const GAL_LIGHT_DIM: vec3u = vec3u(64u, 64u, 12u);
const GAL_LIGHT_CELLS: u32 = 49152u;
const GAL_LIGHT_LAYERS: u32 = 8u;
const GAL_LIGHT_R0: f32 = 0.0085;
const GAL_LIGHT_LN: f32 = 6.9;
const GAL_LIGHT_HEIGHTS: f32 = 2.0;
const GAL_LIGHT_TOP: f32 = 1.27;

fn galLightOpacity(k: f32) -> f32 { return log_one_plus(3.0 * k); }

fn galLightHeight(d: f32, h: f32) -> f32 {
  let x = abs(d) / h;
  let w = select(3.5 + 2.0 * log(max(x, 1e-9) / 2.33333) / log(max(GAL_LIGHT_TOP / h, 9.33333) / 2.33333), 5.0 * x / (1.0 + x), x < 2.33333);
  return sign(d) * min(w / 6.0, 1.0);
}

fn galLightHeightAt(q: f32, h: f32) -> f32 {
  let w = 6.0 * abs(q);
  if (w < 3.5) { return sign(q) * h * w / (5.0 - w); }
  return sign(q) * h * 2.33333 * exp(0.5 * (w - 3.5) * log(max(GAL_LIGHT_TOP / h, 9.33333) / 2.33333));
}

fn galLightFall(r2: f32, d: f32) -> f32 { return r2 + d * d + 0.0144; }

fn galLightUvw(xy: vec2f, phase: f32, q: f32) -> vec3f {
  let u = (0.5 * log(max(dot(xy, xy), 1e-12)) - log(GAL_LIGHT_R0)) / GAL_LIGHT_LN;
  return vec3f((atan2(xy.y, xy.x) - phase) / GAL_TWO_PI, u, clamp(0.5 * (q + 1.0), 0.5 / 12.0, 1.0 - 0.5 / 12.0));
}

// source: 1, x, y, z, xy, yz, xz, x^2 - y^2, 3 z^2 - 1
fn galLightMoments(d: vec3f) -> array<f32, 9> {
  return array<f32, 9>(1.0, d.x, d.y, d.z, d.x * d.y, d.y * d.z, d.x * d.z, d.x * d.x - d.y * d.y, 3.0 * d.z * d.z - 1.0);
}

struct GalCorners { cell: array<u32, 8>, share: array<f32, 8> }

fn galCorners(uvw: vec3f, dim: vec3u) -> GalCorners {
  let size = vec3f(dim);
  let x = fract(uvw.x) * size.x - 0.5;
  let yz = clamp(uvw.yz * size.yz - 0.5, vec2f(0.0), size.yz - 1.0);
  let low = floor(vec3f(x, yz));
  let part = vec3f(x, yz) - low;
  var corners: GalCorners;
  for (var i = 0u; i < 8u; i++) {
    let step = vec3u(i & 1u, (i >> 1u) & 1u, i >> 2u);
    let at = vec3u((u32(low.x + size.x) + step.x) % dim.x, min(vec2u(low.yz) + step.yz, dim.yz - 1u));
    let share = mix(vec3f(1.0) - part, part, vec3f(step));
    corners.cell[i] = (at.z * dim.y + at.y) * dim.x + at.x;
    corners.share[i] = share.x * share.y * share.z;
  }
  return corners;
}

struct GalLightPlace { corners: GalCorners, fall: f32 }

fn galLightPlace(base: u32, p: vec3f) -> GalLightPlace {
  let geom = galHead(base, GALAXY_HEAD_GAS_GEOM);
  let row = galGasRow(base, log(max(length(p.xy), 1e-9) / geom.x) / geom.y, 0u);
  let dz = galSheetD(base, p, length(p.xy) * GAL_TWO_PI / 256.0);
  return GalLightPlace(galCorners(galLightUvw(p.xy, row.w, galLightHeight(dz, GAL_LIGHT_HEIGHTS * row.x)), GAL_LIGHT_DIM), galLightFall(dot(p.xy, p.xy), dz));
}

struct GalLitDust { seen: vec3f, absorbed: f32 }

// source: e0d9805e3 starlight.wgsl toward_eye: the light scattered toward the eye, to the second order of the directions it comes from, and the beam of the bulge and bar in full. Light moves against the way it is seen in, so the cosine with the way out to the eye is that of the ray itself.
fn galLitDust(base: u32, colour: u32, p: vec3f, o: vec3f, g: vec3f) -> GalLitDust {
  let place = galLightPlace(base, p);
  let table = colour + GALAXY_COLOUR_ROWS;
  var s: array<vec4f, 8>;
  for (var i = 0u; i < 8u; i++) {
    let share = place.corners.share[i] / place.fall;
    if (share <= 0.0) { continue; }
    for (var l = 0u; l < GAL_LIGHT_LAYERS; l += 2u) {
      let row = bitcast<vec4u>(volume_store[table + 4u * place.corners.cell[i] + (l >> 1u)]);
      s[l] += share * vec4f(unpack2x16float(row.x), unpack2x16float(row.y));
      s[l + 1u] += share * vec4f(unpack2x16float(row.z), unpack2x16float(row.w));
    }
  }
  let y = galLightMoments(o);
  let b = g * s[7].w * place.fall;
  let c = dot(o, -p / max(length(p), 1e-9));
  let beam = 4.0 * GAL_PI * phase_hg3(vec3f(c), b) - vec3f(1.0) - 3.0 * b * c - 5.0 * b * b * (1.5 * c * c - 0.5);
  return GalLitDust(max(galLightSum(s, y, g, beam), vec3f(0.0)), s[0].w);
}

fn galLightSum(s: array<vec4f, 8>, y: array<f32, 9>, g: vec3f, beam: vec3f) -> vec3f {
  var first = vec3f(0.0);
  var second = vec3f(0.0);
  for (var m = 0u; m < 8u; m++) {
    let i = 3u * m;
    let v = vec3f(s[1u + i / 4u][i % 4u], s[1u + (i + 1u) / 4u][(i + 1u) % 4u], s[1u + (i + 2u) / 4u][(i + 2u) % 4u]);
    first += select(vec3f(0.0), v * y[m + 1u], m < 3u);
    second += select(vec3f(0.0), v * y[m + 1u] * select(3.0, select(0.75, 0.25, m == 7u), m >= 6u), m >= 3u);
  }
  return s[0].xyz + 3.0 * g * first + 5.0 * g * g * second + s[7].xyz * beam;
}
