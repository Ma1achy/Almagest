// Planetary nebulae in the march (physics/planetary/, kinds/nebula/pn-gpu.ts; CPU twin kinds/nebula/planetary/map.ts). A nebula is a
// prim on the octree's nodes (VT_PRIM_PN). It is far smaller than any structure of the disc's dust, so its light joins
// the ray at one depth and costs the main march no steps. Its rows sit in vt_tables:
//   0  light of the high ions, hydrogen, the low ions (l_nebula's units), its star (1e6 Lsun r)
//   1  corner of its map in the atlas (x, y), directions n (0: no map), slices m along z
//   2  grid radius (pc), rms radius (pc), outer radius of its plain shell (pc), first row of its globules (0: none)
// Globules (one nebula at a time, the largest on the screen; pn-gpu.ts globuleRows):
//   0  first axis of the grid on the sky, share of the light the globules drawn give
//   1  second axis, half width of the grid (outer radii)
//   then PN_CELLS x PN_CELLS cells, four a row: 16 x first place in the list + how many; the list, four a row;
//   and three rows a globule: place (outer radii), radius of its head; axis its tail lies along, its length; light, stretch, bend, seed
// Its maps lie in the texture of small tiles, VT_TILES_NEBULAE rows in.
// rows of PN: written by tools/rows/write.mjs, do not edit
const PN_ROWS: u32 = 3u;
const PN_LIGHT: u32 = 0u;  // high, hydrogen, low, star
const PN_MAP: u32 = 1u;  // x, y, n, m
const PN_SIZE: u32 = 2u;  // grid, rms, outer, globules
// end of the rows of PN
// rows of PN_GLOBS: written by tools/rows/write.mjs, do not edit
const PN_GLOBS_ROWS: u32 = 3090u;
const PN_GLOBS_FIRST: u32 = 0u;  // x, y, z, share
const PN_GLOBS_SECOND: u32 = 1u;  // x, y, z, half
const PN_GLOBS_CELLS: u32 = 2u;  // 400 rows
const PN_GLOBS_LIST: u32 = 402u;  // 1536 rows
const PN_GLOBS_KNOTS: u32 = 1938u;  // 1152 rows
// end of the rows of PN_GLOBS
// rows of PN_KNOT: written by tools/rows/write.mjs, do not edit
const PN_KNOT_ROWS: u32 = 3u;
const PN_KNOT_PLACE: u32 = 0u;  // x, y, z, size
const PN_KNOT_TAIL: u32 = 1u;  // x, y, z, long
const PN_KNOT_LOOK: u32 = 2u;  // light, stretch, bend, seed
// end of the rows of PN_KNOT
// What the texels are counted in (pn-map.ts).
const PN_UNIT: f32 = 64.0;
const PN_STEP: f32 = 0.04;
const PN_STEPS: f32 = 32.0;
// Inner over outer radius of the plain shell.
const PN_INNER: f32 = 0.62;
// Every map has a coarse copy of 32 x 32 directions and 20 slices for a nebula of few pixels, in the atlas behind the small maps.
const PN_COARSE: vec4f = vec4f(162.0, 0.0, 32.0, 20.0);
const PN_COARSE_Z: f32 = 40.0;
const PN_CELLS: u32 = 40u;
const PN_LISTED: u32 = 6144u;

fn vt_oct(d: vec3f) -> vec2f {
  let q = d.xy / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-30);
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}

// Light per unit volume at p (grid radius 1), from a map at `m` (corner x, y, directions, slices) that starts at slice z0.
fn pn_light(m: vec4f, z0: f32, p: vec3f) -> vec3f {
  let r = length(p);
  if (r >= 1.0) { return vec3f(0.0); }
  let z = z0 + clamp(pow(r, 1.0 / 1.3) * m.w, 0.5, m.w - 0.5);
  let uv = m.xy + 1.0 + vt_oct(p / max(r, 1e-9)) * m.z;
  return textureSampleLevel(t_tiles, s_vt, vec3f(uv.x, uv.y + VT_TILES_NEBULAE, z) / vec3f(textureDimensions(t_tiles)), 0.0).xyz * PN_UNIT;
}
// Length of ta..tb inside a ball met at b +- h.
fn pn_inside(b: f32, h2: f32, ta: f32, tb: f32) -> f32 {
  let h = sqrt(max(h2, 0.0));
  return max(min(tb, b + h) - max(ta, b - h), 0.0);
}

// One globule: a head lit on the side of the star and a ragged tail behind it. e: the ray's closest point from the head's
// middle, v: the ray's way, px: pixel, all in outer radii. Light per area; its integral over the sky is about 1.
fn pn_globule(e0: vec3f, v: vec3f, s: f32, tail: vec4f, look: vec4f, px: f32) -> f32 {
  let away = tail.xyz - v * dot(tail.xyz, v);
  let across = max(length(away), 0.02);
  let ax = away / across;
  let e = e0 - v * dot(e0, v);
  var x = dot(e, ax) / s;
  var y = dot(e, cross(v, ax)) / s;
  let soft = px / s;
  let long = tail.w / s * across;
  if (abs(y) > 2.6 + 2.0 * soft || x < -2.2 * look.y - 2.0 * soft || x > long + 2.0 + 2.0 * soft) { return 0.0; }
  let seed = vec3f(look.w * 57.0, look.w * 131.0, 0.0);
  // No head is a ball: drawn out, pinched, with bays in its rim.
  let bay = gamer_noise(0u, vec3f(1.1 * x, 1.1 * y, dot(e, e) * 0.0) + seed) + 0.6 * gamer_noise(0u, vec3f(2.7 * x, 2.7 * y, 3.0) + seed);
  y += look.z * x * 0.35 + 0.28 * bay;
  let u = vec2f(x / look.y, y);
  let rho = length(u) * (1.0 + 0.26 * bay);
  let depth = sqrt(max(1.0 - rho * rho, 0.0));
  let lit = -dot(tail.xyz, v);
  // Light of its near and far skin where they face the star; the far one shines through the dust inside.
  let side = -x / look.y * across;
  let near = max(side - depth * lit, 0.0);
  let far = max(side + depth * lit, 0.0);
  let edge = 1.0 - smoothstep(1.0 - 0.7 * min(soft, 1.0) - 0.12, 1.0 + 0.7 * min(soft, 1.0) + 0.12, rho);
  let glow = exp(-3.0 * max(rho - 1.0, 0.0)) * smoothstep(0.6, -1.0, u.x) * 0.12;
  // Brightest where it faces the star squarely, dark behind.
  let front = near + 0.35 * far;
  let head = 1.6 * front * front / (depth + 0.40) * edge * (0.8 + 0.8 * max(0.5 + bay, 0.0)) + glow;
  // The tail thins and fades outward, in shreds.
  var wake = 0.0;
  if (x > -0.5 && tail.w > 0.0) {
    let k = clamp(x / max(long, 0.3), 0.0, 1.0);
    let shred = gamer_noise(0u, vec3f(0.9 * x, 2.2 * y, 7.0) + seed) + 0.7 * gamer_noise(0u, vec3f(2.1 * x, 5.0 * y, 9.0) + seed);
    let wide = mix(0.85, 0.35, k) + 0.25 * soft;
    let z = (y + 0.9 * k * gamer_noise(0u, vec3f(0.5 * x, 1.0, 2.0) + seed)) / wide;
    wake = 0.42 * exp(-0.5 * z * z * z * z) * (1.0 - k) * (1.0 - k) * smoothstep(-0.5, 0.8, x) * max(0.7 + 1.1 * shred, 0.0);
  }
  // Its whole light is 1 on the mean of all sides [M].
  return (head + wake) / (s * s * (2.55 * look.y + 0.48 * long));
}
fn pn_globules(first: u32, near: vec3f, v: vec3f, px: f32) -> f32 {
  let a = vt_tables[first];
  let b = vt_tables[first + PN_GLOBS_SECOND];
  let q = (vec2f(dot(near, a.xyz), dot(near, b.xyz)) / b.w * 0.5 + 0.5) * f32(PN_CELLS);
  if (any(q < vec2f(0.0)) || any(q >= vec2f(f32(PN_CELLS)))) { return 0.0; }
  let i = u32(q.x) + PN_CELLS * u32(q.y);
  let cell = u32(vt_tables[first + PN_GLOBS_CELLS + i / 4u][i % 4u]);
  let list = first + PN_GLOBS_CELLS + PN_CELLS * PN_CELLS / 4u;
  var sum = 0.0;
  for (var k = 0u; k < (cell & 15u); k++) {
    let j = cell / 16u + k;
    let g = list + PN_LISTED / 4u + PN_KNOT_ROWS * u32(vt_tables[list + j / 4u][j % 4u]);
    let at = vt_tables[g];
    let look = vt_tables[g + PN_KNOT_LOOK];
    sum += look.x * pn_globule(near - at.xyz, v, at.w, vt_tables[g + PN_KNOT_TAIL], look, px);
  }
  return sum;
}

// One too small for its shape, as a screen of light (engine/volume/shaders/sample/screens.wgsl): its star, a point, and its gas.
const PN_SHAPE_PX: f32 = 3.0;
fn pn_is_small(q: VtPrim, fp: f32) -> bool { return vt_tables[u32(q.params.x) + PN_SIZE].z <= PN_SHAPE_PX * fp * q.params.y; }
fn pn_screen(at: f32, side2: f32, q: VtPrim, fp: f32, lw: f32) {
  let row = u32(q.params.x);
  let light = vt_tables[row] * (lw * lw);
  let rms = vt_tables[row + PN_SIZE].y / q.params.y;
  let soft = 0.25 * fp * fp;
  light_screen_add(at, side2, soft + 1e-20, vec4f(0.0), light.w);
  light_screen_add(at, side2, rms * rms / 3.0 + soft, vec4f(light.xyz, 0.0), 0.0);
}
fn pn_glow(hits: ptr<function, VtMarchHits>, s: VtSpan, q: VtPrim, oc: vec3f, dl: vec3f, ray: VtRay, lw: f32) {
  let row = u32(q.params.x);
  let pc = q.params.y;
  let vv = max(dot(dl, dl), 1e-30);
  let ts = -dot(oc, dl) / vv;
  let near = oc + ts * dl;
  let dd = dot(near, near);
  let fp = (ray.fp0 + ray.fp_rate * max(ts, 0.0)) * lw;
  if (dd > q.params.z * q.params.z + 7.5 * fp * fp) { return; }
  var light = vt_tables[row] * (lw * lw);
  let g = vt_tables[row + PN_SIZE];
  let soft = 0.25 * fp * fp;
  let speed = sqrt(vv);
  // The star is a point: a Gaussian as narrow as the pixel allows.
  vt_neb_add(hits, s, ts, dd, soft + 1e-20, speed, vec4f(0.0), light.w);
  let show = smoothstep(PN_SHAPE_PX, 2.0 * PN_SHAPE_PX, g.z / pc / max(fp, 1e-30));
  if (show < 1.0) {
    let rms = g.y / pc;
    vt_neb_add(hits, s, ts, dd, rms * rms / 3.0 + soft, speed, (1.0 - show) * vec4f(light.xyz, 0.0), 0.0);
  }
  if (g.w > 0.0 && ts >= s.t0 && ts < s.t1) {
    let first = u32(g.w);
    let R = g.z / pc;
    let part = vt_tables[first].w;
    let bright = pn_globules(first, near / R, dl / speed, fp / R) / (R * R);
    // Dense gas: hydrogen and the low ions. What the globules give, the rest of the nebula gives less.
    if (bright > 0.0) { vt_neb_put(hits, s, ts, speed / (0.5 * R), vec4f(0.0, light.y, light.z, 0.25 * light.z) * bright, 0.0); }
    light *= vec4f(1.0, 1.0 - part, 1.0 - 1.25 * part, 1.0);
  }
  let map = vt_tables[row + PN_MAP];
  let R = select(g.z, g.x, map.z > 0.0) / pc;
  if (show <= 0.0 || dd >= R * R) { return; }
  let h = sqrt((R * R - dd) / vv);
  let t0 = max(s.t0, ts - h);
  let t1 = min(s.t1, ts + h);
  if (t1 <= t0) { return; }
  var sum = vec3f(0.0);
  if (map.z > 0.0) {
    let chord = (t1 - t0) * speed / R;
    let px = fp / R;
    // Never so long that a step passes over the part that holds the light (g.y: its rms radius).
    let n = clamp(ceil(chord / max(min(1.5 * px, 0.4 * g.y / g.x), PN_STEP)), 8.0, PN_STEPS);
    let dt = (t1 - t0) / n;
    // Eddies too fine for the map (texels of 3.5 / n) push its gas about, and gather it into thin sheets that are threads
    // where they are seen edge-on. One read of the stirring tile a lit place does both: the push of one place serves the next.
    let size = 6.0 / map.z;
    let show_eddy = 1.0 - smoothstep(0.05, 0.25, px / size);
    // The coarse copy where a pixel is wider than the map's own texels, both for a stretch between.
    let wide = smoothstep(4.0, 9.0, px * map.z);
    let slot = select(1.0 + f32(map.x > 200.0) + 2.0 * f32(map.y > 0.0), 0.0, map.x < 1.0);
    let coarse = PN_COARSE + vec4f(34.0 * slot, 0.0, 0.0, 0.0);
    let phase = fract(f32(row) * vec3f(0.6180339, 0.7548777, 0.5698403));
    var push = vec3f(0.0);
    for (var i = 0.0; i < n; i += 1.0) {
      let p = (oc + (t0 + (i + ray.jitter) * dt) * dl) / R;
      var e = vec3f(0.0);
      if (wide < 1.0) { e = (1.0 - wide) * pn_light(map, 0.0, p + push); }
      if (wide > 0.0) { e += wide * pn_light(coarse, PN_COARSE_Z, p); }
      if (show_eddy > 0.0 && e.x + e.y + e.z > 0.02) {
        let w = vt_stir(p.zxy / (6.5 * size) + phase, 0.0);
        push = (0.16 * size * show_eddy) * w.yzx;
        // Mean 1 over the tile.
        e *= mix(1.0, 0.45 + 1.96 * exp(-w.w * w.w / 0.18), show_eddy);
      }
      sum += e;
    }
    sum *= dt * speed / (R * R * R);
  } else {
    // A thick even shell in closed form until its map arrives (or where there is no room for one).
    let ri = PN_INNER * R;
    let len = pn_inside(ts, (R * R - dd) / vv, t0, t1) - pn_inside(ts, (ri * ri - dd) / vv, t0, t1);
    sum = vec3f(len * speed / (4.18879 * (R * R * R - ri * ri * ri)));
  }
  vt_neb_put(hits, s, 0.5 * (t0 + t1), 10.0 / (t1 - t0), vec4f(show * light.xyz * sum, 0.0), 0.0);
}
