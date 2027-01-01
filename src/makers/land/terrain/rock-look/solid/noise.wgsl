// #import ../../../../../core/random/lattice.wgsl

const ROCK_PI: f32 = 3.14159265;
const ROCK_TAU: f32 = 6.28318531;
const ROCK_R3: f32 = 0.8660254;

fn rock_hash_u(a: u32, b: u32, seed: u32) -> u32 {
  return lattice_terrain(a, b, 0u, seed);
}

fn rock_hash2(a: i32, b: i32, seed: u32) -> u32 {
  return lattice_terrain(u32(a), u32(b), 0u, seed);
}

fn rock_hash3(a: i32, b: i32, c: i32, seed: u32) -> u32 {
  return lattice_terrain(u32(a), u32(b), u32(c), seed);
}

// source: legacy crags/photo-real/src/noise.rs hash and bit
fn crag_hash(a: i32, b: i32, c: i32, seed: u32) -> u32 {
  return lattice_weather(u32(a), u32(b), u32(c), seed);
}

fn rock_mul(a: u32, b: u32) -> u32 {
  return a * b;
}

// The eight corners of a cell. A ray asks a wide cell again and again: the ground's shader keeps them instead, see kept.wgsl.
// #place corners-begin
fn rock_corners(x: i32, y: i32, z: i32, seed: u32, crag: bool) -> array<u32, 8> {
  var h: array<u32, 8>;
  for (var c: i32 = 0; c < 8; c++) {
    let a = x + (c & 1);
    let b = y + ((c >> 1) & 1);
    let d = z + (c >> 2);
    if (crag) {
      h[c] = crag_hash(a, b, d, seed);
    } else {
      h[c] = rock_hash3(a, b, d, seed);
    }
  }
  return h;
}
// #place corners-end

fn crag_bit(h: u32, k: u32) -> f32 {
  let w0 = h ^ (rock_mul(k, 0x9e3779b9u) + 0x7f4a7c15u);
  let w1 = rock_mul(w0 ^ (w0 >> 16u), 0x45d9f3bu);
  let w2 = rock_mul(w1 ^ (w1 >> 16u), 0x45d9f3bu);
  return f32((w2 ^ (w2 >> 16u)) >> 8u) * (1.0 / 16777216.0);
}

fn crag_luck(h: u32, k: u32) -> f32 {
  let x = crag_bit(h, k) * 2.0 - 1.0;
  return x * (0.35 + 0.65 * x * x);
}

fn rock_bit(h: u32, shift: u32) -> f32 {
  return f32((h >> shift) & 1023u) / 1023.0;
}

fn rock_step(lo: f32, hi: f32, x: f32) -> f32 {
  let span = hi - lo;
  if (abs(span) < 1e-9) {
    return select(0.0, 1.0, x >= hi);
  }
  let t = clamp((x - lo) / span, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

// source: legacy rock-look/land-kinds/lib.ts n2 unit-variance gradient scale 4.636
fn rock_grad2(h: u32, dx: f32, dy: f32) -> f32 {
  let ang = f32(h & 255u) * (ROCK_TAU / 256.0);
  return (cos(ang) * dx + sin(ang) * dy) * 4.636;
}

fn rock_noise2(x: f32, y: f32, seed: u32) -> f32 {
  let ix = i32(floor(x));
  let iy = i32(floor(y));
  let fx = x - floor(x);
  let fy = y - floor(y);
  let ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  let uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);
  let n00 = rock_grad2(rock_hash2(ix, iy, seed), fx, fy);
  let n10 = rock_grad2(rock_hash2(ix + 1, iy, seed), fx - 1.0, fy);
  let n01 = rock_grad2(rock_hash2(ix, iy + 1, seed), fx, fy - 1.0);
  let n11 = rock_grad2(rock_hash2(ix + 1, iy + 1, seed), fx - 1.0, fy - 1.0);
  return mix(mix(n00, n10, ux), mix(n01, n11, ux), uy);
}

// source: legacy rock-look/land-kinds/lib.ts n3 unit-variance Fibonacci sphere scale 5.2423
fn rock_grad3(h: u32, dx: f32, dy: f32, dz: f32) -> f32 {
  let idx = f32(h & 255u);
  let gz = 1.0 - (2.0 * idx + 1.0) / 256.0;
  let gr = sqrt(max(0.0, 1.0 - gz * gz));
  let phi = idx * 2.39996323;
  return (gr * cos(phi) * dx + gr * sin(phi) * dy + gz * dz) * 5.2423;
}

fn rock_noise3(x: f32, y: f32, z: f32, seed: u32) -> f32 {
  let ix = i32(floor(x));
  let iy = i32(floor(y));
  let iz = i32(floor(z));
  let fx = x - floor(x);
  let fy = y - floor(y);
  let fz = z - floor(z);
  let ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  let uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);
  let uz = fz * fz * fz * (fz * (fz * 6.0 - 15.0) + 10.0);
  let h = rock_corners(ix, iy, iz, seed, false);
  let c000 = rock_grad3(h[0], fx, fy, fz);
  let c100 = rock_grad3(h[1], fx - 1.0, fy, fz);
  let c010 = rock_grad3(h[2], fx, fy - 1.0, fz);
  let c110 = rock_grad3(h[3], fx - 1.0, fy - 1.0, fz);
  let c001 = rock_grad3(h[4], fx, fy, fz - 1.0);
  let c101 = rock_grad3(h[5], fx - 1.0, fy, fz - 1.0);
  let c011 = rock_grad3(h[6], fx, fy - 1.0, fz - 1.0);
  let c111 = rock_grad3(h[7], fx - 1.0, fy - 1.0, fz - 1.0);
  let z0 = mix(mix(c000, c100, ux), mix(c010, c110, ux), uy);
  let z1 = mix(mix(c001, c101, ux), mix(c011, c111, ux), uy);
  return mix(z0, z1, uz);
}

// source: legacy crags/photo-real/src/noise.rs grad and gn
fn crag_grad(h: u32, x: f32, y: f32, z: f32) -> f32 {
  let k = h & 15u;
  if (k == 0u || k == 12u) { return x + y; }
  if (k == 1u || k == 13u) { return y - x; }
  if (k == 2u) { return x - y; }
  if (k == 3u) { return -x - y; }
  if (k == 4u) { return x + z; }
  if (k == 5u) { return z - x; }
  if (k == 6u) { return x - z; }
  if (k == 7u) { return -x - z; }
  if (k == 8u) { return y + z; }
  if (k == 9u || k == 14u) { return z - y; }
  if (k == 10u) { return y - z; }
  return -y - z;
}

fn crag_gn(px: f32, py: f32, pz: f32, seed: u32) -> f32 {
  let ix = i32(floor(px));
  let iy = i32(floor(py));
  let iz = i32(floor(pz));
  let fx = px - floor(px);
  let fy = py - floor(py);
  let fz = pz - floor(pz);
  let ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  let uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);
  let uz = fz * fz * fz * (fz * (fz * 6.0 - 15.0) + 10.0);
  let h = rock_corners(ix, iy, iz, seed, true);
  let g000 = crag_grad(h[0] >> 7u, fx, fy, fz);
  let g100 = crag_grad(h[1] >> 7u, fx - 1.0, fy, fz);
  let g010 = crag_grad(h[2] >> 7u, fx, fy - 1.0, fz);
  let g110 = crag_grad(h[3] >> 7u, fx - 1.0, fy - 1.0, fz);
  let g001 = crag_grad(h[4] >> 7u, fx, fy, fz - 1.0);
  let g101 = crag_grad(h[5] >> 7u, fx - 1.0, fy, fz - 1.0);
  let g011 = crag_grad(h[6] >> 7u, fx, fy - 1.0, fz - 1.0);
  let g111 = crag_grad(h[7] >> 7u, fx - 1.0, fy - 1.0, fz - 1.0);
  return mix(mix(mix(g000, g100, ux), mix(g010, g110, ux), uy), mix(mix(g001, g101, ux), mix(g011, g111, ux), uy), uz);
}

// source: legacy crags/crags/src/mass.rs vn
fn rock_vec_noise3(px: f32, py: f32, pz: f32, seed: u32) -> vec3f {
  let ix = i32(floor(px));
  let iy = i32(floor(py));
  let iz = i32(floor(pz));
  let fx = px - floor(px);
  let fy = py - floor(py);
  let fz = pz - floor(pz);
  let ux = fx * fx * (3.0 - 2.0 * fx);
  let uy = fy * fy * (3.0 - 2.0 * fy);
  let uz = fz * fz * (3.0 - 2.0 * fz);
  let corner = rock_corners(ix, iy, iz, seed, true);
  var ax: f32 = 0.0;
  var ay: f32 = 0.0;
  var az: f32 = 0.0;
  for (var c: i32 = 0; c < 8; c++) {
    let a = c & 1;
    let b = (c >> 1) & 1;
    let d = c >> 2;
    let h = corner[c];
    let w = select(1.0 - ux, ux, a == 1) * select(1.0 - uy, uy, b == 1) * select(1.0 - uz, uz, d == 1);
    ax += f32(h & 1023u) * w;
    ay += f32((h >> 10u) & 1023u) * w;
    az += f32((h >> 20u) & 1023u) * w;
  }
  let inv = 2.0 / 1023.0;
  return vec3f(ax * inv - 1.0, ay * inv - 1.0, az * inv - 1.0);
}

fn rock_line(idx: i32, seed: u32, jitter: f32) -> f32 {
  return f32(idx) + jitter * (rock_bit(rock_hash2(idx, 3, seed), 0u) - 0.5);
}

fn rock_stretch(coord: f32, seed: u32, jitter: f32) -> i32 {
  let base = i32(floor(coord));
  if (coord < rock_line(base, seed, jitter)) {
    return base - 1;
  }
  if (coord >= rock_line(base + 1, seed, jitter)) {
    return base + 1;
  }
  return base;
}

// source: legacy crags/crags/src/mass.rs row
fn crag_row_edge(k: i32, jit: f32, seed: u32) -> f32 {
  return f32(k) + jit * (crag_bit(crag_hash(k, 13, 0, seed), 1u) - 0.5);
}

fn crag_row(x: f32, jit: f32, seed: u32) -> vec4f {
  let i = i32(floor(x));
  var a = crag_row_edge(i, jit, seed);
  var b = crag_row_edge(i + 1, jit, seed);
  var n = i;
  if (x < a) {
    b = a;
    a = crag_row_edge(i - 1, jit, seed);
    n = i - 1;
  } else if (x > b) {
    a = b;
    b = crag_row_edge(i + 2, jit, seed);
    n = i + 1;
  }
  return vec4f(f32(n), x - a, b - x, 0.5 * (a + b));
}

// The n-th of the cells before, at and after the one that holds a place along an axis, the nearer side first.
fn crag_cell_step(n: i32, at: f32) -> i32 {
  let near = select(-1, 1, at > 0.5);
  return select(select(0 - near, near, n == 1), 0, n == 0);
}

// A middle lies 0.05 or more inside its cell: no middle of that cell is nearer than this, squared.
fn crag_cell_gap(step: i32, at: f32) -> f32 {
  let gap = max(max(f32(step) + 0.05 - at, at - f32(step) - 0.95), 0.0);
  return gap * gap;
}

fn crag_cell_middle(h: u32) -> vec3f {
  return vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) * (0.9 / 1023.0) + vec3f(0.05);
}

// source: legacy crags/crags/src/mass.rs poly (3x3x3 Voronoi cell center, edge distance, hash); then how far along a way the next face lies. Cells too far to matter are left out, which changes no answer.
fn crag_poly(px: f32, py: f32, pz: f32, way: vec3f, seed: u32) -> array<f32, 6> {
  let base = floor(vec3f(px, py, pz));
  let ix = i32(base.x);
  let iy = i32(base.y);
  let iz = i32(base.z);
  let at = vec3f(px, py, pz) - base;
  var best_d2: f32 = 9.0;
  var middle = at;
  var best_h: u32 = 0u;
  for (var c: i32 = 0; c < 3; c++) {
    let dz = crag_cell_step(c, at.z);
    let gap_z = crag_cell_gap(dz, at.z);
    if (gap_z >= best_d2) { continue; }
    for (var b: i32 = 0; b < 3; b++) {
      let dy = crag_cell_step(b, at.y);
      let gap_y = gap_z + crag_cell_gap(dy, at.y);
      if (gap_y >= best_d2) { continue; }
      for (var a: i32 = 0; a < 3; a++) {
        let dx = crag_cell_step(a, at.x);
        if (gap_y + crag_cell_gap(dx, at.x) >= best_d2) { continue; }
        let h = crag_hash(ix + dx, iy + dy, iz + dz, seed);
        let to = crag_cell_middle(h) + vec3f(f32(dx), f32(dy), f32(dz));
        let d2 = dot(to - at, to - at);
        if (d2 < best_d2) {
          best_d2 = d2;
          middle = to;
          best_h = h;
        }
      }
    }
  }
  // The face towards a middle lies at least half as far as that middle is farther than the nearest.
  let own_d = sqrt(best_d2);
  var edge_d: f32 = 9.0;
  var ahead: f32 = 9.0;
  var most_d2: f32 = 1e9;
  let asked = any(way != vec3f(0.0));
  for (var c: i32 = 0; c < 3; c++) {
    let dz = crag_cell_step(c, at.z);
    let gap_z = crag_cell_gap(dz, at.z);
    if (gap_z >= most_d2) { continue; }
    for (var b: i32 = 0; b < 3; b++) {
      let dy = crag_cell_step(b, at.y);
      let gap_y = gap_z + crag_cell_gap(dy, at.y);
      if (gap_y >= most_d2) { continue; }
      for (var a: i32 = 0; a < 3; a++) {
        let dx = crag_cell_step(a, at.x);
        if (gap_y + crag_cell_gap(dx, at.x) >= most_d2) { continue; }
        let to = crag_cell_middle(crag_hash(ix + dx, iy + dy, iz + dz, seed)) + vec3f(f32(dx), f32(dy), f32(dz));
        let g = to - middle;
        let gl2 = dot(g, g);
        if (gl2 < 1e-9) { continue; }
        let off = dot(0.5 * (to + middle) - at, g);
        edge_d = min(edge_d, off / sqrt(gl2));
        var far = max(edge_d, 0.0);
        if (asked) {
          let rate = dot(way, g);
          if (rate > 1e-6) {
            ahead = min(ahead, max(off, 0.0) / rate);
          }
          far = max(far, ahead * length(way));
        }
        most_d2 = (own_d + 2.0 * far) * (own_d + 2.0 * far);
      }
    }
  }
  let m = base + middle;
  return array<f32, 6>(m.x, m.y, m.z, max(edge_d, 0.0), f32(best_h & 16777215u), ahead);
}

// source: legacy crags/crags/src/mass.rs at_near chips smoothed across Voronoi borders; then how far this shift holds before the next begins to blend in, and how much the next differs
fn crag_chip_vec(px: f32, py: f32, pz: f32, seed: u32) -> array<f32, 5> {
  let base = floor(vec3f(px, py, pz));
  let ix = i32(base.x);
  let iy = i32(base.y);
  let iz = i32(base.z);
  let at = vec3f(px, py, pz) - base;
  var d_a: f32 = 9.0;
  var d_b: f32 = 9.0;
  var h_a: u32 = 0u;
  var h_b: u32 = 0u;
  for (var c: i32 = 0; c < 3; c++) {
    let dz = crag_cell_step(c, at.z);
    let gap_z = crag_cell_gap(dz, at.z);
    if (gap_z >= d_b) { continue; }
    for (var b: i32 = 0; b < 3; b++) {
      let dy = crag_cell_step(b, at.y);
      let gap_y = gap_z + crag_cell_gap(dy, at.y);
      if (gap_y >= d_b) { continue; }
      for (var a: i32 = 0; a < 3; a++) {
        let dx = crag_cell_step(a, at.x);
        if (gap_y + crag_cell_gap(dx, at.x) >= d_b) { continue; }
        let h = crag_hash(ix + dx, iy + dy, iz + dz, seed);
        let to = crag_cell_middle(h) + vec3f(f32(dx), f32(dy), f32(dz)) - at;
        let d2 = dot(to, to);
        if (d2 < d_a) {
          d_b = d_a;
          h_b = h_a;
          d_a = d2;
          h_a = h;
        } else if (d2 < d_b) {
          d_b = d2;
          h_b = h;
        }
      }
    }
  }
  let ba = crag_bit(h_a, 3u);
  let va = vec3f(f32(h_a & 1023u), f32((h_a >> 10u) & 1023u), f32((h_a >> 20u) & 1023u)) * (2.0 / 1023.0) - vec3f(1.0);
  let bb = crag_bit(h_b, 3u);
  let vb = vec3f(f32(h_b & 1023u), f32((h_b >> 10u) & 1023u), f32((h_b >> 20u) & 1023u)) * (2.0 / 1023.0) - vec3f(1.0);
  let sa = va * (0.12 + 0.88 * ba * ba * ba);
  let sb = vb * (0.12 + 0.88 * bb * bb * bb);
  let k = rock_step(0.0, 0.14, sqrt(d_b) - sqrt(d_a));
  let apart = sqrt(d_b) - sqrt(d_a);
  let shift = mix(0.5 * (sa + sb), sa, k);
  return array<f32, 5>(shift.x, shift.y, shift.z, max(0.5 * (apart - 0.14), 0.0), length(sa - sb));
}

// source: legacy rock-look/rock-look/blocks.ts facets: the lean of the nearest cell and of the next. Cells too far to matter are left out, which changes no answer.
fn rock_facet_tilt(h: u32, way: vec3f, seed: u32, step_share: f32) -> f32 {
  let g = rock_hash_u(h, 1u, seed);
  return dot(vec3f(rock_bit(g, 0u), rock_bit(g, 10u), rock_bit(g, 20u)) - vec3f(0.5), way) * 2.0 + step_share * (rock_bit(g, 5u) - 0.5);
}

fn rock_facets3(px: f32, py: f32, pz: f32, scale_m: f32, lean: f32, seed: u32, step_share: f32) -> f32 {
  let q = vec3f(px, py, pz) / scale_m;
  let base = floor(q - vec3f(0.5));
  let at = q - base - vec3f(0.5);
  let first = select(0, 1, at.x > 0.5) + select(0, 2, at.y > 0.5) + select(0, 4, at.z > 0.5);
  var d_a: f32 = 1e9;
  var d_b: f32 = 1e9;
  var h_a: u32 = 0u;
  var h_b: u32 = 0u;
  var w_a = vec3f(0.0);
  var w_b = vec3f(0.0);
  for (var n: i32 = 0; n < 8; n++) {
    let c = n ^ first;
    let cell = vec3f(f32(c & 1), f32((c >> 1) & 1), f32(c >> 2));
    let gap = max(abs(at - cell) - vec3f(0.35), vec3f(0.0));
    if (dot(gap, gap) >= d_b) {
      continue;
    }
    let h = rock_hash3(i32(base.x) + (c & 1), i32(base.y) + ((c >> 1) & 1), i32(base.z) + (c >> 2), seed);
    let way = at - cell - 0.7 * (vec3f(rock_bit(h, 0u), rock_bit(h, 10u), rock_bit(h, 20u)) - vec3f(0.5));
    let d = dot(way, way);
    if (d < d_a) {
      d_b = d_a;
      h_b = h_a;
      w_b = w_a;
      d_a = d;
      h_a = h;
      w_a = way;
    } else if (d < d_b) {
      d_b = d;
      h_b = h;
      w_b = way;
    }
  }
  let t_a = rock_facet_tilt(h_a, w_a, seed, step_share);
  let t_b = rock_facet_tilt(h_b, w_b, seed, step_share);
  let blend = rock_step(0.0, 0.10, d_b - d_a);
  return scale_m * lean * (0.5 * (t_a + t_b) + 0.5 * blend * (t_a - t_b));
}

// source: legacy crags/crags/src/relief.rs Lie::up
fn rock_strat_height_m(pos_m: vec3f, dip_slope: f32, dip_way_rad: f32, fold_amp_m: f32, fold_wave_m: f32, seed: u32) -> f32 {
  let along_dip = pos_m.x * cos(dip_way_rad) + pos_m.y * sin(dip_way_rad);
  var strat = pos_m.z + dip_slope * along_dip + 5.0 * crag_gn(pos_m.x / 420.0, pos_m.y / 420.0, 0.5, seed + 1u);
  if (fold_amp_m > 0.0) {
    let wave_m = max(fold_wave_m, 16.0);
    let phase_base = (along_dip + 0.55 * pos_m.z) / wave_m + 0.35 * crag_gn(pos_m.x / (wave_m * 3.0), pos_m.y / (wave_m * 3.0), pos_m.z / (wave_m * 4.0), seed + 2u);
    let angle = phase_base * ROCK_TAU;
    strat += fold_amp_m * (sin(angle) + 0.28 * sin(2.0 * angle + 0.7))
      + 0.16 * fold_amp_m * sin(angle * 4.3 + 1.0 + 1.3 * crag_gn(pos_m.x / wave_m, pos_m.y / wave_m, pos_m.z / wave_m, seed + 3u));
  }
  return strat;
}
