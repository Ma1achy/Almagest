// GPU twin of ringWeights (gas-field.ts). One workgroup per radius
// per integer arm pattern. Each invocation owns up to four azimuths.
struct Row {
  geom: vec4f, column: vec4f, emission: vec4f,
  arms: vec4f, spiral: vec4f, sheet: vec4f, fleece: vec4f,
  spurs: vec4f, nuclear: vec4f, oval: vec4f, bar: vec4f, ridge: vec4f,
  pressure: vec4f, cnm: vec4f, warp: vec4f, corr: vec4f,
  wander: vec4f, patches: vec4f, holes: vec4f, lanes: vec4f,
}
@group(0) @binding(0) var<storage, read> rows: array<Row>;
@group(0) @binding(1) var<storage, read> data: array<f32>;
@group(0) @binding(2) var<storage, read_write> weights: array<vec4f>;
@group(0) @binding(3) var gas: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var aux: texture_storage_2d<rgba32float, write>;
// The diffuse ionised layer's source on a coarse, unwound log-polar grid:
// weighted sources, then the spread light. Twin: gas-maps.ts spreadDig.
@group(0) @binding(5) var<storage, read_write> dig: array<f32>;

const TURN = 6.28318530718;
const DIFFUSE = .4;  // params.diffuseH2
fn wrap(x: f32) -> f32 { return x - TURN * round(x / TURN); }
fn gaussian(x: f32) -> f32 { return exp(-.5 * x * x); }
fn phiAt(q: Row, j: u32) -> f32 { return TURN * (f32(j) + .5) / q.geom.w + q.geom.z; }

fn barWeight(q: Row, theta: f32) -> f32 {
  if (q.bar.x == 0.) { return 1.; }
  let nt = i32(q.bar.z);
  let v = fract(theta * q.bar.w / (TURN * .5)) * q.bar.z - .5;
  let a = i32(q.bar.y) * nt;
  let i = a + (i32(floor(v)) + nt) % nt;
  let j = a + (i32(floor(v)) + 1) % nt;
  let d = mix(mix(data[i], data[j], fract(v)), mix(data[i + nt], data[j + nt], fract(v)), fract(q.bar.y));
  return mix(1., d, q.bar.x);
}

// Gradient noise on the integer lattice: gamer_noise of dust-field.wgsl, gamerNoise of gamer.ts.
fn lattice(c: vec3i, d: vec3f) -> f32 {
  let u = vec3u(c);
  var h = u.x * 0x8da6b343u + u.y * 0xd8163841u + u.z * 0xcb1ab31fu;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h ^= h >> 16u;
  let r = (h >> 2u) * 0x55555556u;
  let a = select(d.x, d.y, r >= 0x80000000u);
  let b = select(d.z, d.y, r < 0x40000000u);
  return select(a, -a, (h & 1u) != 0u) + select(b, -b, (h & 2u) != 0u);
}
fn noise(p: vec3f) -> f32 {
  let cell = floor(p); let i = vec3i(cell); let f = p - cell;
  let u = f * f * f * (f * (f * 6. - 15.) + 10.);
  var v: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3i(k & 1, (k >> 1u) & 1, (k >> 2u) & 1);
    v[k] = lattice(i + o, f - vec3f(o));
  }
  let a = mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y);
  let b = mix(mix(v[4], v[5], u.x), mix(v[6], v[7], u.x), u.y);
  return mix(a, b, u.z);
}
// Displacement normal to the arm (x, unit rms) and log density (y, unit
// rms) of the kiloparsec structure. Twin: structureAt in disc-structure.ts.
const PERIOD = array<f32, 5>(8.000000, 4.000000, 2.000000, 1.000000, 0.500000);
const LOG_GAIN = array<f32, 5>(1.882346, 1.696465, 1.528940, 1.377958, 1.241885);
const SHIFT_GAIN = array<f32, 5>(2.530381, 1.771267, 1.239887, 0.867921, 0.607544);
const LOG_TOTAL = 3.492840;
const RIDGE_GAIN = 1.510021;
fn structure(q: Row, phi: f32) -> vec3f {
  let r = q.geom.x;
  let angle = phi + q.wander.y * log(r);
  let xy = r * vec2f(cos(angle), sin(angle));
  var sum = vec2f(0.);
  for (var k = 0u; k < 5u; k++) {
    let w = 1. - smoothstep(.25, .5, .5 * q.wander.w * length(vec2f(1., q.wander.y)) / PERIOD[k]);
    if (w <= 0.) { continue; }
    let p = xy / PERIOD[k] + q.patches.xy + f32(k) * vec2f(17., 29.);
    let within = smoothstep(.4, 1., r / PERIOD[k]) * LOG_GAIN[k];
    // Ridged: long lanes with hollows between them, same mean and rms as the noise.
    sum.y += w * within * (.2645 - abs(noise(vec3f(p, f32(k) + .5)) + .15)) * RIDGE_GAIN;
    sum.x += w * SHIFT_GAIN[k] * noise(vec3f(p, f32(k) + 16.5));
  }
  // Patches wider than the orbit are only a gradient; the rest take their share of the spread.
  var kept = 0.;
  for (var k = 0u; k < 5u; k++) {
    if (1. - smoothstep(.25, .5, .5 * q.wander.w * length(vec2f(1., q.wander.y)) / PERIOD[k]) <= 0.) { continue; }
    let within = smoothstep(.4, 1., r / PERIOD[k]) * LOG_GAIN[k];
    kept += within * within;
  }
  if (kept > 0.) { sum.y *= LOG_TOTAL / sqrt(kept); }
  let d2 = r * r + 8.2 * 8.2 - 2. * r * 8.2 * cos(phi);
  let gate = 1. - q.wander.z * exp(-.5 * d2 / (.3 * .3));
  return vec3f(sum * gate, gate);
}

// Superbubble holes: gas left at a place, mean 1. Twin: holesAt in disc-structure.ts.
const HOLE_SIZE = array<f32, 3>(1., .5, .25);
const HOLE_CELL = 1.5;
const LANE_SIGMA = .65;
const SUN_COLUMN = vec2f(1., .43);
const HOLE_THROUGH = 0.666667;
const HOLE_RIM = 0.558873;
fn hash(x: i32, y: i32, k: u32) -> u32 {
  var h = u32(x) * 0x8da6b343u + u32(y) * 0xd8163841u + k * 0xcb1ab31fu;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return h ^ (h >> 16u);
}
fn holes(q: Row, phi: f32, local: f32, gate: f32) -> f32 {
  let r = q.geom.x;
  let angle = phi + .5 * q.wander.y * log(r);
  let xy = r * vec2f(cos(angle), sin(angle));
  var gain = 1.;
  for (var k = 0u; k < 3u; k++) {
    let size = HOLE_SIZE[k];
    let share = q.holes.x * local * (1. - smoothstep(1., 2., size / q.holes.y));
    let w = 1. - smoothstep(.12, .25, q.wander.w / size);
    if (w <= 0. || share <= 0.) { continue; }
    let p = xy / (HOLE_CELL * size) + q.patches.xy + f32(k) * vec2f(7., 13.);
    let i = vec2i(floor(p));
    let bend = exp(1.8 * noise(vec3f(1.5 * HOLE_CELL * p, f32(k) + 40.5)));
    let whole = max(0., 1. + 3.5 * noise(vec3f(2. * HOLE_CELL * p, f32(k) + 55.5))) / 1.083;
    for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
      let c = i + vec2i(a, b);
      let u = hash(c.x, c.y, 3u * k + 1u);
      let v = hash(c.x, c.y, 3u * k + 2u);
      let full = smoothstep(0., .15, share - f32(u >> 16u) / 65536.);
      if (full <= 0.) { continue; }
      let x = exp2(f32(u & 65535u) / 65536. - .5);
      let open = min(1., size * x / (HOLE_THROUGH * q.holes.y));
      let d = length(p - vec2f(c) - vec2f(f32(v >> 16u), f32(v & 65535u)) / 65536.) / (.5 / HOLE_CELL * x) * bend;
      if (d > 1.5) { continue; }
      let inside = 1. - smoothstep(.2, 1.15, d);
      let rim = smoothstep(.7, 1.15, d) * (1. - smoothstep(1.15, 1.5, d));
      gain *= 1. + full * w * open * (.3 + .55 * f32(((u ^ v) >> 8u) & 255u) / 255.) * gate * (HOLE_RIM * rim * whole - inside);
    } }
  }
  return gain;
}

// Cloud complexes, few large and many small. Twin: complexesAt in disc-structure.ts.
const COMPLEX_SIZE = array<f32, 3>(1.6, .8, .4);
const COMPLEX_TWIST = array<f32, 3>(1., .8, .6);
const COMPLEX_SHARE = array<f32, 3>(0.386221, 0.221826, 0.127405);
const COMPLEX_PEAK = 3.;
fn complexes(q: Row, phi: f32, gate: f32) -> f32 {
  let r = q.geom.x;
  var sum = 0.;
  for (var k = 0u; k < 3u; k++) {
    let size = COMPLEX_SIZE[k];
    let w = (1. - smoothstep(.12, .25, q.wander.w / size)) * smoothstep(.4, 1., r / size);
    if (w <= 0.) { continue; }
    let angle = phi + q.wander.y * COMPLEX_TWIST[k] * log(r);
    let e = r * vec2f(cos(angle), sin(angle)) / (HOLE_CELL * size) + q.patches.xy + f32(k) * vec2f(5., 11.);
    // The lattice itself is bent, so its rows do not show as even spurs.
    let p = e + 1.5 * vec2f(noise(vec3f(.45 * e, f32(k) + 80.5)), noise(vec3f(.45 * e, f32(k) + 90.5)));
    let i = vec2i(floor(p));
    let bend = exp(1.6 * noise(vec3f(2. * HOLE_CELL * p, f32(k) + 70.5)));
    for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
      let c = i + vec2i(a, b);
      let u = hash(c.x, c.y, 3u * k + 31u);
      let v = hash(c.x, c.y, 3u * k + 32u);
      let full = smoothstep(0., .15, COMPLEX_SHARE[k] - f32(u >> 16u) / 65536.);
      if (full <= 0.) { continue; }
      let radius = .5 / HOLE_CELL * exp2(f32(u & 65535u) / 65536. - .5);
      let d = length(p - vec2f(c) - vec2f(f32(v >> 16u), f32(v & 65535u)) / 65536.) / radius * bend;
      if (d < 1.) { sum += w * full * (1. - smoothstep(0., 1., d)); }
    } }
  }
  return 1. + gate * COMPLEX_PEAK * sum;
}

// W, the shocked lane, fragments and the log density of the patches.
fn response(q: Row, angle: f32, j: u32) -> vec4f {
  let field = structure(q, angle);
  let arm = angle - q.wander.x * field.x;
  let base = u32(q.arms.x);
  var norm = 0.; var shock = 0.; var lane = 0.; var born = 0.;
  for (var k = 0u; k < u32(q.arms.y); k++) {
    let d = wrap(arm - data[base + 64u + k]);
    let u = fract(d * q.arms.w / 64.) * 64.;
    let j = u32(u) % 64u;
    let w = gaussian(d * q.arms.z / 1.35);
    norm += w;
    shock += w * mix(data[base + j], data[base + (j + 1u) % 64u], fract(u));
    lane += gaussian(q.geom.x * q.spiral.x * d / q.sheet.y);
    born += gaussian(q.geom.x * q.spiral.x * wrap(d - .5 * q.spurs.w) / (2.5 * q.sheet.y));
  }
  shock /= max(norm, 1e-30);
  let patchy = exp(LANE_SIGMA * field.y - .5 * pow(LANE_SIGMA * field.z, 2.));
  // Feathers: crossings of this ring as azimuth, gain, 1 / width. Twin: feathers.ts featherSum.
  var feather = 0.;
  for (var i = u32(q.fleece.y); i < min(u32(q.spurs.x), arrayLength(&data)); i += 3u) {
    let x = wrap(arm - data[i]) * data[i+2u];
    if (x * x < 20.) { feather += data[i+1u] * exp(-.5 * x * x); }
  }
  hole[j] = vec2f(field.z, holes(q, angle, 1. + q.spiral.z * (1.5 * born - .5), field.z * q.spurs.y) * complexes(q, angle, field.z * q.spurs.y) * (1. + feather * patchy));
  var fl = 0.;
  for (var i = u32(q.fleece.x); i < min(u32(q.fleece.y), arrayLength(&data)); i += 6u) {
    let d = wrap(angle - data[i]);
    let a = d / data[i+1u];
    if (abs(a) <= 2.6) {
      let dr = (q.geom.y - data[i+2u] * exp(d * data[i+3u])) / data[i+4u];
      fl = max(fl, data[i+5u] * exp(-.5 * (dr * dr + a * a)));
    }
  }
  fl = min(1., fl);
  let excess = shock - 1.;
  let nuclear = 1. + q.nuclear.x * gaussian(sin(q.nuclear.y * (angle - q.nuclear.z)) / q.nuclear.w);
  let theta = angle - q.oval.w;
  let radius = q.geom.y * (1. - q.oval.y * cos(2. * theta));
  let crowd = 1. + q.oval.z * gaussian((radius - q.oval.x) / (.08 * q.oval.x));
  let w = (1. + q.spiral.z * excess) * (1. + q.fleece.z * fl) * nuclear * crowd * barWeight(q, theta);
  return vec4f(w, lane * q.spiral.y * patchy, 1. + q.fleece.w * fl * fl, field.y);
}

var<workgroup> subtotal: array<vec4f, 128>;
var<workgroup> raw: array<vec2f, 512>;
var<workgroup> kernel: array<f32, 257>;
var<workgroup> hole: array<vec2f, 512>;  // how far the random field counts here, gas left by the holes

// The final component can reduce the maximum instead of the sum.
fn reduce(t: u32, v: vec4f, peak: bool) -> vec4f {
  subtotal[t] = v;
  workgroupBarrier();
  for (var d = 64u; d > 0u; d >>= 1u) {
    if (t < d) {
      let a = subtotal[t]; let b = subtotal[t+d];
      subtotal[t] = vec4f(a.xyz + b.xyz, select(a.w + b.w, max(a.w, b.w), peak));
    }
    workgroupBarrier();
  }
  let s = subtotal[0];
  workgroupBarrier();
  return s;
}

// Dense part of a cell whose column is x over the column of equal parts. Twin: molecular in gas-field.ts.
const SHIELD_INDEX = 1.3; const PASSAGE_INDEX = .45;
fn dense(x: f32, index: f32) -> f32 { let a = pow(max(x, 0.), index); return a / (1. + a); }
var<workgroup> cells: array<f32, 512>;
// Log of that column for a ring of `cells`, solved by Newton's method. Twin: equalColumn.
fn equalColumn(t: u32, n: u32, ratio: f32, index: f32) -> f32 {
  var sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) { sums.x += cells[j]; }
  var level = log(max(reduce(t, sums, false).x, 1e-30) / f32(n)) - log(ratio) / index;
  for (var k = 0u; k < 8u; k++) {
    sums = vec4f(0.);
    for (var j = t; j < n; j += 128u) {
      let f = dense(cells[j] * exp(-level), index);
      sums += cells[j] * vec4f(f, 1. - f, f * (1. - f), 0.);
    }
    let s = reduce(t, sums, false);
    let safe = max(s, vec4f(1e-30));
    level += (log(safe.x / safe.y) - log(ratio)) / (index * safe.z * (1. / safe.x + 1. / safe.y));
  }
  return level;
}

fn unit(x: f32, total: f32, n: f32) -> f32 {
  if (total <= 0.) { return 1.; }
  return x * n / total;
}

@compute @workgroup_size(128)
fn rings(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) t: u32,
         @builtin(num_workgroups) size: vec3u) {
  let index = id.x + id.y * size.x;
  let q = rows[index];
  let n = size.x;
  let nf = f32(n);
  var values: array<vec4f, 4>;
  var phases: array<vec4f, 4>;
  var sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let v = response(q, phiAt(q, j), j);
    values[j/128u] = v;
    sums += v;
  }
  let totals = reduce(t, sums, false);
  sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    let w = unit(values[a].x, totals.x, nf);
    // Leroy pressure = self gravity * W² + stellar term * W.
    let pressure = w * (q.pressure.x + (w - 1.) * q.pressure.y);
    let cold = min(q.cnm.y, q.cnm.x * pow(max(0., pressure) / q.pressure.w, q.cnm.z));
    let pair = vec2f(q.ridge.z, q.ridge.w * pow(pressure / q.pressure.x, q.pressure.z));
    raw[j] = w * pair / (pair.x + pair.y);
    let d = phiAt(q, j) - q.ridge.x;
    let bar = exp(LANE_SIGMA * values[a].w - .5 * pow(LANE_SIGMA * hole[j].x, 2.)) *
      (q.lanes.z * gaussian(q.geom.x * wrap(d) / q.holes.z) + q.lanes.w * gaussian(q.geom.x * wrap(phiAt(q, j) - q.lanes.x) / q.lanes.y));
    phases[a] = vec4f(0., 0., cold, bar);
    sums.z += bar;
    sums.w = max(sums.w, values[a].y);
  }
  let reach = u32(q.sheet.w);
  for (var j = t; j <= reach; j += 128u) {
    kernel[j] = gaussian(f32(j) / q.sheet.z) * select(1., .5, j == n/2u);
  }
  let ridges = reduce(t, sums, true);
  let mixed = .6 * q.spiral.z;
  let front = q.holes.w * mixed * min(1., 1.4 * ridges.w) * q.spiral.w;
  sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    var pair = raw[j];
    for (var k = 1u; k <= reach; k++) {
      pair += kernel[k] * (raw[(j+k)%n] + raw[(j+n-k)%n]);
    }
    phases[a].x = pair.x;
    phases[a].y = pair.y;
    sums += vec4f(pair, 0., 0.);
  }
  let blurred = reduce(t, sums, false);
  sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    let v = values[a]; let b = phases[a];
    let frag = unit(v.z, totals.z, nf);
    let hi = frag * mix(1., unit(b.x, blurred.x, nf), b.z);
    let h2 = (1. - mixed) * unit(b.y, blurred.y, nf) + (mixed - front) * frag + front * unit(v.y, totals.y, nf);
    phases[a] = vec4f(hi, h2, b.z, unit(b.w, ridges.z, nf));
    sums.x += hi;
  }
  let atomicSum = reduce(t, sums, false);
  sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    let b = phases[a];
    phases[a].x = mix(unit(b.x, atomicSum.x, nf), b.w, q.ridge.y * b.z);
    sums.x += phases[a].x;
  }
  let barSum = reduce(t, sums, false);
  sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    let b = phases[a];
    let ambient = unit(b.x, barSum.x, nf) * (1. - q.sheet.x);
    let cooled = unit(values[a].y, totals.y, nf) * q.sheet.x;
    let hi = ambient + cooled;
    let h2 = mix(b.y, b.w, q.ridge.y);
    let patches = hole[j].y * exp(q.patches.zw * values[a].w - .5 * pow(q.patches.zw * hole[j].x, vec2f(2.)));
    phases[a] = vec4f(mix(SUN_COLUMN, vec2f(hi, h2) * patches, hole[j].x), (ambient*b.z+cooled)/hi, 0.);
    sums += vec4f(phases[a].xy, 0., 0.);
  }
  let whole = reduce(t, sums, false);
  let hydrogen = q.ridge.zw;
  let mixedGas = hydrogen.x > 0. && hydrogen.y > 0.;
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    phases[a] = vec4f(unit(phases[a].x, whole.x, nf), unit(phases[a].y, whole.y, nf), phases[a].zw);
    cells[j] = dot(hydrogen, phases[a].xy);
  }
  workgroupBarrier();
  // Atomic and molecular gas split by the column of each cell (gas-field.ts shield).
  if (mixedGas) {
    let level = equalColumn(t, n, hydrogen.y / hydrogen.x, PASSAGE_INDEX);
    sums = vec4f(0.);
    for (var j = t; j < n; j += 128u) {
      let a = j / 128u;
      let f = dense(cells[j] * exp(-level), PASSAGE_INDEX);
      phases[a] = vec4f(cells[j] * vec2f(1. - f, f) / hydrogen, phases[a].zw);
      sums += vec4f(phases[a].xy, 0., 0.);
    }
    let parts = reduce(t, sums, false);
    for (var j = t; j < n; j += 128u) {
      let a = j / 128u;
      phases[a] = vec4f(unit(phases[a].x, parts.x, nf), unit(phases[a].y, parts.y, nf), phases[a].zw);
    }
  }
  for (var j = t; j < n; j += 128u) { cells[j] = phases[j / 128u].y; }
  workgroupBarrier();
  // Molecular gas inside clouds (gas-field.ts cloudShare).
  let level = equalColumn(t, n, (1. - DIFFUSE) / DIFFUSE, SHIELD_INDEX);
  sums = vec4f(0.);
  for (var j = t; j < n; j += 128u) {
    let a = j / 128u;
    phases[a].w = cells[j] * dense(cells[j] * exp(-level), SHIELD_INDEX);
    sums.x += phases[a].w;
  }
  let clouds = reduce(t, sums, false);
  for (var j = t; j < n; j += 128u) {
    let b = phases[j / 128u];
    weights[index*n+j] = q.emission.w * vec4f(b.xyz, unit(b.w, clouds.x, nf));
  }
}

fn digSide() -> u32 { return u32(round(sqrt(f32(arrayLength(&dig) / 2u)))); }
fn youngAt(i: u32, j: i32, n: i32) -> f32 {
  let k = i * u32(n) + u32(((j % n) + n) % n);
  var w = weights[k].y;
  if (rows[i].cnm.w > 1.) { w += weights[k + u32(n * n)].y; }
  return w * rows[i].emission.y;
}
// Radius (kpc) and area (kpc^2) of a grid cell on ring i of m, from the map's innermost row.
fn digRing(i: u32, m: u32, n: u32) -> vec2f {
  let span = rows[0].corr.w;
  let inner = rows[0].geom.x * exp(-.5 * span / f32(n));
  let area = .5 * TURN * inner * inner * exp(2. * span * f32(i) / f32(m)) * (exp(2. * span / f32(m)) - 1.) / f32(m);
  return vec2f(inner * exp(span * (f32(i) + .5) / f32(m)), area);
}
@compute @workgroup_size(8, 8)
fn digGather(@builtin(global_invocation_id) id: vec3u) {
  let m = digSide();
  if (id.x >= m || id.y >= m) { return; }
  let n = u32(rows[0].geom.w);
  let b = n / m;
  var sum = 0.; var total = 0.;
  for (var i = id.x * b; i < (id.x + 1u) * b; i++) {
    let w = exp(2. * rows[0].corr.w * (f32(i - id.x * b) + .5) / f32(n));
    for (var q = 0u; q < b; q++) {
      let phi = TURN * (f32(id.y) + (f32(q) + .5) / f32(b)) / f32(m);
      let x = (phi - rows[i].geom.z) / TURN * f32(n) - .5;
      let j = floor(x);
      sum += w * mix(youngAt(i, i32(j), i32(n)), youngAt(i, i32(j) + 1, i32(n)), x - j);
      total += w;
    }
  }
  // The second half holds what each region leaks, until digSpread fills it.
  let c = id.x * m + id.y;
  dig[c] = sum / total * digRing(id.x, m, n).y * rows[id.x * b].emission.x + dig[m * m + c];
}
@compute @workgroup_size(8, 8)
fn digSpread(@builtin(global_invocation_id) id: vec3u) {
  let m = digSide();
  if (id.x >= m || id.y >= m) { return; }
  let n = u32(rows[0].geom.w);
  let z = rows[0].corr.z;
  let r = digRing(id.x, m, n).x;
  var sum = 0.;
  for (var i = 0u; i < m; i++) {
    let s = digRing(i, m, n).x;
    for (var j = 0u; j < m; j++) {
      let d2 = (r - s) * (r - s) + 2. * r * s * (1. - cos(TURN * (f32(id.y) - f32(j)) / f32(m)));
      let e = d2 + z * z;
      sum += dig[i * m + j] / (e * sqrt(e));
    }
  }
  dig[m * m + id.x * m + id.y] = sum * z / TURN;
}
fn digLayer(q: Row, id: vec2u, n: u32) -> f32 {
  let m = digSide(); let mi = i32(m);
  let x = clamp((f32(id.x) + .5) / f32(n) * f32(m) - .5, 0., f32(m - 1u));
  let i = min(u32(x), m - 2u);
  let y = phiAt(q, id.y) / TURN * f32(m) - .5;
  let b = i32(floor(y));
  let j0 = u32(((b % mi) + mi) % mi); let j1 = (j0 + 1u) % m;
  let o = m * m + i * m;
  return mix(mix(dig[o + j0], dig[o + j1], y - floor(y)), mix(dig[o + m + j0], dig[o + m + j1], y - floor(y)), x - f32(i));
}

// Gas the map leaves out round the Sun, where measured clouds stand for it: all of the cold gas and
// most of the warm. Twin: measuredShare and NEAR_WARM in local-ism.ts, from near-clouds.json and far-clouds.json.
const NEAR_WARM = .3;
fn measured_share(q: Row, at: vec2f) -> f32 {
  if (q.wander.z == 0.) { return 0.; }
  let to = vec2f(8.2 - at.x, at.y);
  let d = length(to);
  let l = (atan2(to.y, to.x) / TURN - floor(atan2(to.y, to.x) / TURN)) * 360.;
  let side = smoothstep(0., 10., l) * (1. - smoothstep(230., 240., l));
  return max(1. - smoothstep(.32, .43, d), side * (1. - smoothstep(1., 1.25, d)));
}

@compute @workgroup_size(8, 8)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(gas).x;
  if (id.x >= n || id.y >= n) { return; }
  let q = rows[id.x];
  let j = id.x*n + id.y;
  var w = weights[j];
  if (q.cnm.w > 1.) { w += weights[j+n*n]; }
  let phi = phiAt(q, id.y);
  let xy = q.geom.x * vec2f(cos(phi), sin(phi));
  var z = 0.;
  for (var k = 0u; k < u32(q.warp.w); k += 3u) {
    let i = u32(q.warp.z) + k;
    z += sin(dot(xy, vec2f(data[i], data[i+1u])) + data[i+2u]);
  }
  z = q.warp.x * sin(phi - q.warp.y) + q.corr.x * z;
  if (q.corr.y > 0.) { z = data[u32(q.corr.y) - 1u + id.y]; }
  let hi = w.x * q.column.x;
  let left = 1. - measured_share(q, xy);
  textureStore(gas, id.xy, vec4f(left*q.column.y*max(0., (w.y - (1. - DIFFUSE)*w.w) / DIFFUSE), left*hi*w.z, mix(NEAR_WARM, 1., left)*hi*(1.-w.z)*q.emission.z, q.column.z*w.y));
  textureStore(aux, id.xy, vec4f(z, digLayer(q, id.xy, n), q.emission.y*w.y, left*q.column.w*w.w));
}
