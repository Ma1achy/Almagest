// #import ./light-table.wgsl
// #import ./stars.wgsl

struct GalFill { base: u32, colour: u32, first: u32, order: u32 }

@group(0) @binding(0) var<uniform> gal_fill: GalFill;
@group(0) @binding(1) var<storage, read_write> volume_store: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> gal_work: array<u32>;

// source: e0d9805e3 starlight-fill.wgsl: the grid the rays read (azimuth, log radius, height), then 4 opacities x 4 ages x 9 moments a cell, then what each cell scatters at two orders.
const GAL_GRID: vec3u = vec3u(256u, 128u, 64u);
const GAL_GRID_WORDS: u32 = 3u;
const GAL_GRID_R0: f32 = 0.0106;
const GAL_GRID_LN: f32 = 7.2154;
const GAL_GRID_H: f32 = 0.0317;
const GAL_MOMENT_WORDS: u32 = 72u;
const GAL_SOURCE_WORDS: u32 = 8u;
const GAL_MOMENTS_AT: u32 = 6291456u;
const GAL_SOURCES_AT: u32 = 9830400u;
const GAL_STAR_SCALE: f32 = 0.0625;
// source: makers/galaxy/physics/dust/grain.ts at 2.3, .78, .33 and .1 um
const GAL_FILL_K: vec4f = vec4f(0.1, 0.6, 1.7, 4.2);
const GAL_FILL_ALBEDO: vec4f = vec4f(0.42, 0.657, 0.627, 0.276);
const GAL_FILL_G: vec4f = vec4f(0.11, 0.44, 0.56, 0.65);

fn galGridHeight(k: f32) -> f32 { let q = 2.0 * (k + 0.5) / 64.0 - 1.0; return GAL_GRID_H * q / (1.0 - abs(q)); }

// source: each cloud widened by half a cell each way, which keeps its mass
fn galCloudMean(base: u32, p: vec3f, away: vec2f, cell: vec3f) -> f32 {
  let clouds = galHeadU(base, GALAXY_HEAD_GAS_MISC).w;
  let w = 0.25 * cell * cell;
  let across = vec3f(-away.y, away.x, 0.0);
  let outward = vec3f(away, 0.0);
  var sum = 0.0;
  for (var c = 0u; c < clouds; c++) {
    let row = base + galHeadU(base, GALAXY_HEAD_PARTS).y + 4u * c;
    let at = volume_store[row];
    let d = p - at.xyz;
    let A = volume_store[row + 1u];
    let B = volume_store[row + 2u];
    let C = volume_store[row + 3u];
    let wide = max(A.w, max(B.w, C.w));
    if (dot(d, d) > 25.0 * (wide * wide + max(w.x, max(w.y, w.z)))) { continue; }
    let v = mat3x3f(
      A.xyz * (A.w * A.w * A.x) + B.xyz * (B.w * B.w * B.x) + C.xyz * (C.w * C.w * C.x) + outward * (w.x * away.x) + across * (w.y * across.x),
      A.xyz * (A.w * A.w * A.y) + B.xyz * (B.w * B.w * B.y) + C.xyz * (C.w * C.w * C.y) + outward * (w.x * away.y) + across * (w.y * across.y),
      A.xyz * (A.w * A.w * A.z) + B.xyz * (B.w * B.w * B.z) + C.xyz * (C.w * C.w * C.z) + vec3f(0.0, 0.0, w.z));
    let k = cross(v[1], v[2]);
    let det = dot(v[0], k);
    let q = (d.x * dot(k, d) + d.y * dot(cross(v[2], v[0]), d) + d.z * dot(cross(v[0], v[1]), d)) / det;
    sum += at.w * exp(-0.5 * q) / (15.74960995 * sqrt(det));
  }
  return sum;
}

fn galFillGrid(column: vec2u) {
  let base = gal_fill.base;
  let r = GAL_GRID_R0 * exp(GAL_GRID_LN * (f32(column.y) + 0.5) / 128.0);
  let a = (f32(column.x) + 0.5) * GAL_TWO_PI / 256.0;
  let away = vec2f(cos(a), sin(a));
  let xy = r * away;
  let voxel = r * max(GAL_GRID_LN / 128.0, GAL_TWO_PI / 256.0);
  let geom = galHead(base, GALAXY_HEAD_GAS_GEOM);
  let h = GAL_LIGHT_HEIGHTS * galGasRow(base, log(r / geom.x) / geom.y, 0u).x;
  let sheet = galSheetD(base, vec3f(xy, 0.0), voxel);
  let dusty = galHead(base, GALAXY_HEAD_PLACE).z > 0.0;
  for (var k = 0u; k < GAL_GRID.z; k++) {
    let p = vec3f(xy, galGridHeight(f32(k)));
    let q = abs(2.0 * (f32(k) + 0.5) / 64.0 - 1.0);
    let dz = min(2.0 * GAL_GRID_H / (64.0 * (1.0 - q) * (1.0 - q)), max(0.5 * abs(p.z), 2e-3));
    let half = vec3f(0.0, 0.0, 0.5 * dz);
    let d = p.z + sheet;
    var dust = 0.0;
    if (dusty) { dust = galGasColumn(base, p - half, p + half, d - half.z, d + half.z, dz, voxel, 0.5, 1.0).plain / dz + galCloudMean(base, p, away, vec3f(r * GAL_GRID_LN / 128.0, r * GAL_TWO_PI / 256.0, dz)); }
    let groups = GALAXY_COLOUR_AGE_SHARES - GALAXY_COLOUR_POPULATIONS;
    let some = galStarlight(base, gal_fill.colour + groups, p, voxel, 0.0, dz, vec4f(1.0));
    let last = galStarlight(base, gal_fill.colour + groups + 8u, p, voxel, 0.0, dz, vec4f(1.0)).x;
    let stars = min(vec4f(some, last) * GAL_STAR_SCALE, vec4f(60000.0));
    let at = GAL_GRID_WORDS * ((k * GAL_GRID.y + column.y) * GAL_GRID.x + column.x);
    gal_work[at] = pack2x16float(vec2f(min(dust, 60000.0), galLightHeight(d, h)));
    gal_work[at + 1u] = pack2x16float(stars.xy);
    gal_work[at + 2u] = pack2x16float(stars.zw);
  }
}

struct GalGridRead { dust: vec2f, stars: vec4f }

fn galGridAt(p: vec3f) -> GalGridRead {
  let u = (0.5 * log(max(dot(p.xy, p.xy), 1e-12)) - log(GAL_GRID_R0)) / GAL_GRID_LN;
  let corners = galCorners(vec3f(atan2(p.y, p.x) / GAL_TWO_PI, u, 0.5 * (p.z / (abs(p.z) + GAL_GRID_H) + 1.0)), GAL_GRID);
  var found = GalGridRead(vec2f(0.0), vec4f(0.0));
  for (var i = 0u; i < 8u; i++) {
    let at = GAL_GRID_WORDS * corners.cell[i];
    found.dust += corners.share[i] * unpack2x16float(gal_work[at]);
    found.stars += corners.share[i] * vec4f(unpack2x16float(gal_work[at + 1u]), unpack2x16float(gal_work[at + 2u]));
  }
  return found;
}

fn galSourceWord(turn: u32, cell: u32, opacity: u32) -> u32 {
  return GAL_SOURCES_AT + (turn * GAL_LIGHT_CELLS + cell) * GAL_SOURCE_WORDS + 2u * opacity;
}

fn galSourceAt(turn: u32, cell: u32, opacity: u32) -> vec4f {
  let at = galSourceWord(turn, cell, opacity);
  return vec4f(unpack2x16float(gal_work[at]), unpack2x16float(gal_work[at + 1u]));
}

struct GalWay { d: vec3f, w: f32 }

// source: directions packed towards the middle of the galaxy, in height and azimuth; 27.29 is sinh(4)
fn galWay(i: u32, j: u32, n: vec2u, toward: vec2f) -> GalWay {
  let lo = asinh((1.0 + toward.y) * 27.2899172);
  let hi = asinh((1.0 - toward.y) * 27.2899172);
  let t = mix(-lo, hi, (f32(i) + 0.5) / f32(n.x));
  let mu = toward.y + sinh(t) / 27.2899172;
  let f = 4.0 * (2.0 * (f32(j) + select(0.75, 0.25, (i & 1u) == 1u)) / f32(n.y) - 1.0);
  let a = toward.x + GAL_PI * sinh(f) / 27.2899172;
  let w = cosh(t) / 27.2899172 * (lo + hi) / f32(n.x) * GAL_PI * cosh(f) / 27.2899172 * 8.0 / f32(n.y);
  let s = sqrt(max(1.0 - mu * mu, 0.0));
  return GalWay(vec3f(s * cos(a), s * sin(a), mu), w);
}

fn galFillMean(x: vec4f) -> vec4f { return select((vec4f(1.0) - exp(-min(x, vec4f(60.0)))) / max(x, vec4f(1e-4)), vec4f(1.0) - 0.5 * x, x < vec4f(1e-3)); }

fn galFillPoint(cell: u32) -> vec3f {
  let geom = galHead(gal_fill.base, GALAXY_HEAD_GAS_GEOM);
  let c = vec3f(vec3u(cell % 64u, (cell / 64u) % 64u, cell / 4096u));
  let r = GAL_LIGHT_R0 * exp(GAL_LIGHT_LN * (c.y + 0.5) / 64.0);
  let row = galGasRow(gal_fill.base, log(r / geom.x) / geom.y, 0u);
  let a = row.w + (c.x + 0.5) / 64.0 * GAL_TWO_PI;
  let xy = r * vec2f(cos(a), sin(a));
  return vec3f(xy, galLightHeightAt(2.0 * (c.z + 0.5) / 12.0 - 1.0, GAL_LIGHT_HEIGHTS * row.x) - galSheetD(gal_fill.base, vec3f(xy, 0.0), r * GAL_TWO_PI / 256.0));
}

fn galFillGather(cell: u32) {
  let order = gal_fill.order;
  let geom = galHead(gal_fill.base, GALAXY_HEAD_GAS_GEOM);
  let p0 = galFillPoint(cell);
  let toward = vec2f(atan2(-p0.y, -p0.x), -p0.z / length(p0));
  let nd = select(vec2u(8u, 8u), vec2u(16u, 12u), order == 0u);
  let ns = select(16u, 64u, order == 0u);
  let first = select(3e-3, 2e-3, order == 0u);
  // source: light that has scattered travels with the similarity-scaled opacity
  let k = select(GAL_FILL_K * (vec4f(1.0) - GAL_FILL_ALBEDO * GAL_FILL_G), GAL_FILL_K, order == 0u);
  var sum: array<array<vec4f, 9>, 4>;
  for (var i = 0u; i < nd.x; i++) {
    for (var j = 0u; j < nd.y; j++) {
      let way = galWay(i, j, nd, toward);
      var light = array<vec4f, 4>(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
      var tau = 0.0;
      let near = max(-dot(p0, way.d), 0.0);
      let miss = max(dot(p0, p0) - near * near, 9e-4);
      var s0 = 0.0;
      for (var n = 0u; n <= ns; n++) {
        var ds = first;
        if (n > 0u && order == 0u) {
          ds = 0.5 * min(s0, sqrt((s0 - near) * (s0 - near) + miss));
          if (s0 < near) { let u = s0 + ds - near; ds = min(ds, 0.5 * sqrt(u * u + miss)); }
        } else if (n > 0u) {
          ds = 0.6793 * s0;
        }
        let p = p0 + way.d * (s0 + 0.5 * ds);
        if (dot(p.xy, p.xy) < 207.0 && abs(p.z) < 2.0) {
          let held = galGridAt(p);
          let dt = held.dust.x * ds;
          let e = exp(-min(k * tau, vec4f(80.0))) * galFillMean(k * dt) * ds;
          if (order == 0u) {
            for (var g = 0u; g < 4u; g++) { light[g] += held.stars[g] / GAL_STAR_SCALE * e; }
          } else if (dt > 1e-7) {
            let phase = galGasRow(gal_fill.base, log(max(length(p.xy), 1e-9) / geom.x) / geom.y, 0u).w;
            let corners = galCorners(galLightUvw(p.xy, phase, held.dust.y), GAL_LIGHT_DIM);
            for (var b = 0u; b < 4u; b++) {
              var made = vec4f(0.0);
              for (var c = 0u; c < 8u; c++) { made += corners.share[c] * galSourceAt((order + 1u) % 2u, corners.cell[c], b); }
              for (var g = 0u; g < 4u; g++) { light[g][b] += made[g] * held.dust.x * e[b]; }
            }
          }
          tau += dt;
        }
        s0 += ray_step(s0, ds, 0.0);
        if (s0 > 12.0) { break; }
      }
      let y = galLightMoments(way.d);
      for (var g = 0u; g < 4u; g++) {
        for (var m = 0u; m < 9u; m++) { sum[g][m] += light[g] * (way.w * y[m]); }
      }
    }
  }
  // source: the last order stands for the ones after it too
  var tail = array<vec4f, 4>(vec4f(1.0), vec4f(1.0), vec4f(1.0), vec4f(1.0));
  if (order == 2u) {
    for (var g = 0u; g < 4u; g++) {
      let before = vec4f(galSourceAt(1u, cell, 0u)[g], galSourceAt(1u, cell, 1u)[g], galSourceAt(1u, cell, 2u)[g], galSourceAt(1u, cell, 3u)[g]);
      let now = GAL_FILL_K * GAL_FILL_ALBEDO * (vec4f(1.0) - GAL_FILL_G) * sum[g][0] / (4.0 * GAL_PI);
      tail[g] = vec4f(1.0) / (vec4f(1.0) - min(now / max(before, vec4f(1e-20)), vec4f(0.6)));
    }
  } else {
    let keep = select(GAL_FILL_K * GAL_FILL_ALBEDO * (vec4f(1.0) - GAL_FILL_G), GAL_FILL_K * GAL_FILL_ALBEDO, order == 0u) / (4.0 * GAL_PI);
    for (var b = 0u; b < 4u; b++) {
      let made = min(vec4f(sum[0][0][b], sum[1][0][b], sum[2][0][b], sum[3][0][b]) * keep[b], vec4f(60000.0));
      let at = galSourceWord(order, cell, b);
      gal_work[at] = pack2x16float(made.xy);
      gal_work[at + 1u] = pack2x16float(made.zw);
    }
  }
  let at = GAL_MOMENTS_AT + cell * GAL_MOMENT_WORDS;
  for (var e = 0u; e < GAL_MOMENT_WORDS; e++) {
    var v = vec2f(0.0);
    for (var h = 0u; h < 2u; h++) {
      let i = 2u * e + h;
      let g = (i / 9u) % 4u;
      v[h] = sum[g][i % 9u][i / 36u] * tail[g][i / 36u];
    }
    if (order > 0u) { v += unpack2x16float(gal_work[at + e]); }
    gal_work[at + e] = pack2x16float(clamp(v, vec2f(-65000.0), vec2f(65000.0)));
  }
}

struct GalBetween { i: u32, f: f32 }

fn galFillBetween(k: f32) -> GalBetween {
  let x = galLightOpacity(k);
  var i = 0u;
  while (i < 2u && x > galLightOpacity(GAL_FILL_K[i + 1u])) { i++; }
  let a = galLightOpacity(GAL_FILL_K[i]);
  return GalBetween(i, clamp((x - a) / (galLightOpacity(GAL_FILL_K[i + 1u]) - a), -0.6, 6.0));
}

fn galFillRead(cell: u32, opacity: u32, group: u32, moment: u32) -> f32 {
  let i = 36u * opacity + 9u * group + moment;
  return unpack2x16float(gal_work[GAL_MOMENTS_AT + cell * GAL_MOMENT_WORDS + i / 2u])[i % 2u];
}

// source: e0d9805e3 starlight.wgsl to_bands: the ages and opacities weighted into the picture's bands, and into the power the dust absorbs
fn galFillBands(cell: u32) {
  let extinction = volume_store[gal_fill.colour + GALAXY_COLOUR_EXTINCTION].xyz;
  let plain = galFillBetween(1.0);
  var node = array<GalBetween, 3>(galFillBetween(extinction.x), galFillBetween(extinction.y), galFillBetween(extinction.z));
  var m: array<vec3f, 9>;
  var beam = vec3f(0.0);
  var spread = 0.0;
  var heat = 0.0;
  for (var g = 0u; g < 4u; g++) {
    let ages = volume_store[gal_fill.colour + GALAXY_COLOUR_AGES + g];
    var ln = vec4f(0.0);
    for (var b = 0u; b < 4u; b++) { ln[b] = log(max(galFillRead(cell, b, g, 0u), 1e-7)); }
    heat += ages.w * exp(mix(ln[plain.i], ln[plain.i + 1u], plain.f));
    for (var c = 0u; c < 3u; c++) {
      let n = node[c];
      let mean = exp(mix(ln[n.i], ln[n.i + 1u], n.f)) * ages[c];
      m[0][c] += mean;
      var v: array<f32, 9>;
      for (var q = 1u; q < 9u; q++) {
        v[q] = mean * mix(galFillRead(cell, n.i, g, q) * exp(-ln[n.i]), galFillRead(cell, n.i + 1u, g, q) * exp(-ln[n.i + 1u]), clamp(n.f, 0.0, 1.0));
        m[q][c] += v[q];
      }
      if (g == 3u) {
        let f1 = max(length(vec3f(v[1], v[2], v[3])), 1e-20);
        let a = vec3f(v[1], v[2], v[3]) / f1;
        let p2 = 1.5 * (2.0 * (v[4] * a.x * a.y + v[5] * a.y * a.z + v[6] * a.x * a.z) + 0.5 * v[7] * (a.x * a.x - a.y * a.y) + v[8] / 3.0 * (a.z * a.z - 0.5 * (a.x * a.x + a.y * a.y)));
        let s = clamp(p2 / f1, clamp(f1 / max(mean, 1e-20), 0.01, 0.97), 0.97);
        beam[c] = min(f1 / s, mean);
        spread += s / 3.0;
      }
    }
  }
  let p = galFillPoint(cell);
  let fall = galLightFall(dot(p.xy, p.xy), galSheetD(gal_fill.base, p, length(p.xy) * GAL_TWO_PI / 256.0));
  var layers: array<vec4f, 8>;
  layers[0] = vec4f(m[0], heat) * fall;
  for (var h = 0u; h < 24u; h++) { layers[1u + h / 4u][h % 4u] = m[1u + h / 3u][h % 3u] * fall; }
  layers[7] = vec4f(beam * fall, spread);
  let table = gal_fill.colour + GALAXY_COLOUR_ROWS + 4u * cell;
  for (var l = 0u; l < 4u; l++) {
    let a = layers[2u * l];
    let b = layers[2u * l + 1u];
    let pairWords = vec4u(pack2x16float(a.xy), pack2x16float(a.zw), pack2x16float(b.xy), pack2x16float(b.zw));
    volume_store[table + l] = bitcast<vec4f>(pairWords);
    layers[2u * l] = abs(vec4f(unpack2x16float(pairWords.x), unpack2x16float(pairWords.y)));
    layers[2u * l + 1u] = abs(vec4f(unpack2x16float(pairWords.z), unpack2x16float(pairWords.w)));
  }
  // source: galLitDust, triangle inequality with |xy| <= 1/2 and |3z²-1| <= 2. The beam peaks forward, |b| <= |g| as spread <= .97.
  let g = abs(volume_store[gal_fill.colour + GALAXY_COLOUR_PHASE].xyz);
  let high = 4.0 * GAL_PI * phase_hg3(vec3f(1.0), g) + 3.0 * g + 2.5 * g * g;
  let peak = galLightSum(layers, array<f32, 9>(1.0, 1.0, 1.0, 1.0, 0.5, 0.5, 0.5, 1.0, 2.0), g, high);
  for (var c = 0u; c < 3u; c++) {
    gal_work[3u * cell + c] = bitcast<u32>(peak[c]);
  }
}

@compute @workgroup_size(8, 8) fn galaxyLightGrid(@builtin(global_invocation_id) id: vec3u) {
  galFillGrid(vec2u(id.x + gal_fill.order, id.y + gal_fill.first));
}

@compute @workgroup_size(64) fn galaxyLightGather(@builtin(global_invocation_id) id: vec3u) {
  if (gal_fill.first + id.x < GAL_LIGHT_CELLS) { galFillGather(gal_fill.first + id.x); }
}

@compute @workgroup_size(64) fn galaxyLightBands(@builtin(global_invocation_id) id: vec3u) {
  if (gal_fill.first + id.x < GAL_LIGHT_CELLS) { galFillBands(gal_fill.first + id.x); }
}

// source: galFillGrid scratch is free once the moments have been gathered. Positive IEEE floats sort as unsigned words.
fn galLightPeak(first: u32, end: u32, stride: u32) -> vec3u {
  var peak = vec3u(0u);
  for (var i = first; i < end; i += stride) {
    peak = max(peak, vec3u(gal_work[3u * i], gal_work[3u * i + 1u], gal_work[3u * i + 2u]));
  }
  return peak;
}

@compute @workgroup_size(256) fn galaxyLightKnown(@builtin(local_invocation_index) lane: u32) {
  let peak = galLightPeak(lane, GAL_LIGHT_CELLS, 256u);
  for (var c = 0u; c < 3u; c++) { gal_work[3u * lane + c] = peak[c]; }
  storageBarrier();
  if (lane == 0u) {
    volume_store[gal_fill.colour + GALAXY_COLOUR_LIT] = vec4f(1.0, bitcast<vec3f>(galLightPeak(0u, 256u, 1u)));
  }
}
