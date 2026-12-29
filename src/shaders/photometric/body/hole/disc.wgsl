// Disc of gas round a black hole. Lengths in GM/c^2, disc axes: z is the axis, the gas turns from x to y. Twin: core/src (swirl.rs, model.rs, ray.rs).
// Every bit of gas is a grey black body at its own temperature; the shift of its light is worked out here, from the speed of the gas and the way of the ray.
// The store holds the density itself, so that reading between cells keeps the mass; its logarithm lost 10% of it.
const HD_PI = 3.14159265358979; const HD_TP = 6.28318530717959; const HD_BAND = 0.75;
struct HdRow { t: f32, h: f32, k: f32, spread: f32, tau: f32, skin: f32, extra: f32, contrast: f32, q: vec4f }   // ln T, ln height, ln opacity in the plane, spread of ln T | ln depth, skin, heat of thin gas, lumps | light of the layer for an even source and for one that grows with depth, what keeps the mean of T^4
fn hd_row(row: u32, h: HoleDisc, lr: f32) -> HdRow {
  let x = clamp((lr - h.lr0) / h.dlr, 0.0, HD_RADII - 1.001); let i = row + HD_RADIUS + 3u * u32(x); let f = fract(x);
  let a = mix(rows[i], rows[i + 3u], f); let b = mix(rows[i + 1u], rows[i + 4u], f); return HdRow(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w * h.contrast, mix(rows[i + 2u], rows[i + 5u], f));
}
fn hd_hash(i: u32, j: u32, k: u32, s: u32) -> u32 { var h = i * 374761393u + j * 668265263u + k * 1440662683u + s * 1274126177u; h = (h ^ (h >> 15u)) * 2246822519u; h = (h ^ (h >> 13u)) * 3266489917u; return h ^ (h >> 16u); }
fn hd_corner(h: u32, x: f32, y: f32, z: f32) -> f32 { let q = h & 15u; let u = select(y, x, q < 8u); let v = select(select(z, x, q == 12u || q == 14u), y, q < 4u); return select(-u, u, (q & 1u) == 0u) + select(-v, v, (q & 2u) == 0u); }
fn hd_noise(p: vec3f, ny: u32, s: u32) -> f32 {
  let f = floor(p); let i = vec3i(f); let x = p - f; let w = x * x * x * (x * (x * 6.0 - 15.0) + 10.0); let j0 = u32(i.y - i32(ny) * i32(floor(f.y / f32(ny)))); let j1 = (j0 + 1u) % ny; var o = 0.0;
  for (var a = 0u; a < 2u; a++) { for (var c = 0u; c < 2u; c++) {
    let X = u32(i.x) + a; let Z = u32(i.z) + c; let dx = x.x - f32(a); let dz = x.z - f32(c); let ww = select(1.0 - w.x, w.x, a == 1u) * select(1.0 - w.z, w.z, c == 1u);
    o += ww * mix(hd_corner(hd_hash(X, j0, Z, s), dx, x.y, dz), hd_corner(hd_hash(X, j1, Z, s), dx, x.y - 1.0, dz), w.y);
  } }
  return o * 3.72;
}
fn hd_tame(v: f32) -> f32 { let x = v * v / 10.24; return v / pow(1.0 + x * x * x, 1.0 / 6.0); }
// The pattern (swirl.rs, fields): rounded, ridges, largest lumps, share of the first too fine for a cell. cell: of the store, in azimuth and in ln r; cz: its height over r; foot: width of what is seen over r, for a place read by itself
fn hd_fields(row: u32, h: HoleDisc, lr: f32, phi: f32, zr: f32, cell: vec2f, cz: f32, foot: f32) -> vec4f {
  let b = lr / HD_BAND; let j = floor(b); var f = b - j; f = f * f * (3.0 - 2.0 * f); let om = 1.0 / (exp(1.5 * lr) + h.a); let n = i32(h.octaves); let two = sqrt(h.large * h.large + exp2(-2.0 * h.slope));
  var tot = 0.0; var tof = 0.0; for (var e = 0; e < n; e++) { let g = select(1.0, h.large * h.large, e == 0); tot += g * exp2(-2.0 * h.slope * f32(e)); tof += g * exp2(-2.0 * h.fine * f32(e)); }
  var s = vec4f(0.0);
  for (var q = 0; q < 2; q++) {
    let wb = select(cos(0.5 * HD_PI * f), sin(0.5 * HD_PI * f), q == 1); if (wb < 1e-3) { continue; }
    for (var l = 0; l < 2; l++) {
      let c = rows[row + HD_CLOCKS + u32((i32(j) + q + 2) * 2 + l)]; let age = c.x; let sd = u32(c.z); let w = wb * sin(HD_PI * age / c.y); if (w < 1e-3) { continue; }
      let turns = age * om / HD_TP; let born = h.born * (0.4 + 1.2 * f32((sd * 7919u) & 1023u) / 1023.0); let y0 = fract((phi - om * age + born * lr) / HD_TP); let sh = born + HD_TP * 1.5 * turns; let st = sqrt(h.wide * h.wide + sh * sh);
      let blur = max(foot * st, max(max(cell.x, cell.y * sqrt(h.wide * h.wide + (sh - h.shear) * (sh - h.shear))), cz / h.tall)); let ny = h.cells;
      var x0 = lr / HD_TP * h.wide; let z0 = (zr - h.rise * turns) / (HD_TP * h.tall);
      if (h.lean > 0.0) { x0 += h.lean * zr / HD_TP * h.wide * (0.6 + 0.5 * hd_noise(vec3f(x0 * ny * 1.7 + 41.3, y0 * ny, 7.7), u32(ny), sd + 55u)) * select(-1.0, 1.0, (sd & 1u) == 1u); }
      var d = vec2f(0.0); var big = 0.0; var rough = 1.0;
      for (var e = 0; e < n; e++) {
        let N = u32(ny) << u32(e); let nn = f32(N); let fe = f32(e); let fd = clamp(1.5 - 2.2 * blur * nn / HD_TP, 0.0, 1.0); if (fd <= 0.0) { break; }
        var v = hd_noise(vec3f((x0 + d.x) * nn + 17.3 * fe, (y0 + d.y) * nn, z0 * nn + 5.1 * fe), N, sd + 131u * u32(e)); let first = select(1.0, h.large, e == 0); let am = exp2(-h.slope * fe) * first;
        if (e == 2) { rough = exp(h.rough * big / two - h.rough * h.rough); } let g = rough * (0.815 - abs(v)) * 1.725; if (e >= 2) { v *= rough; }
        s += w * fd * vec4f(am * v, exp2(-h.fine * fe) * g * first, 0.0, w * am * am * fd); if (e < 2) { big += am * v * fd; }
        if (e < 3) { d += h.warp / nn * vec2f(v / st, hd_noise(vec3f(x0 * nn + 91.7, y0 * nn, z0 * nn + 3.3), N, sd + 977u + u32(e))); }
      }
      s.z += w * big;
    }
  }
  return vec4f(hd_tame(s.x / sqrt(tot)), hd_tame(s.y / sqrt(tof)), hd_tame(s.z / two), max(1.0 - s.w / tot, 0.0));
}
// gas above height p over the density at p
fn hd_over(p: f32, sk: f32) -> f32 {
  let g = 1.0 / (1.0 / sk + 0.2 + 0.5 * sk + 1.1 * max(p - 2.0, 0.0)); if (p >= 2.0) { return g; } let t = sk - (sk - g) * exp(-(2.0 - max(p, 1.0)) / sk); if (p >= 1.0) { return t; }
  let q = p * p; return (0.7468 - p * (1.0 - q * (1.0 / 3.0 - q * (0.1 - q * 0.0199))) + 0.3679 * t) * exp(q);
}
// density over that of the smooth disc in its plane, q heights up
fn hd_dense(h: HoleDisc, w: HdRow, lr: f32, q: f32, o: vec4f) -> f32 { return hd_gas(h, w, lr, q, o).x; }
// x: that density; y: gas above the place in the same measure times the height, the lumpy body and the haze over it each by its own law (model.rs, density)
fn hd_gas(h: HoleDisc, w: HdRow, lr: f32, q: f32, o: vec4f) -> vec2f {
  let a = abs(q); let x = (h.rout - lr) / h.rim + h.tear * (o.z + 0.6 * o.x) - 0.25 * max(a - 0.8, 0.0); if (x <= 1.0 - sqrt(21.9 / h.soft)) { return vec2f(0.0); }
  let k = select(1.0, exp(-h.soft * (1.0 - x) * (1.0 - x)), x < 1.0); let up = exp(h.hump * (1.8 - 0.8 * k) * o.z + 0.07 * o.x) * (0.55 + 0.45 * k); let p = a / up; if (p >= 5.0) { return vec2f(0.0); }
  let s = h.calm + (w.contrast * (1.6 - 0.6 * k) - h.calm) * clamp(p / 0.9 - 0.2 + (1.0 - k), 0.0, 1.0);
  let kept = 1.0 - o.w;                                                     // share of the spread that can be seen: what even lumps add to the mean is taken off by it (march.py, amount)
  let lump = h.floor_ + (1.0 - h.floor_) * exp(s * (o.x * sqrt(1.0 - h.ridge) - o.y * sqrt(h.ridge)) - s * s * (h.even1 + h.even2 * s) * kept);
  var d = exp(select(-1.0 - (p - 1.0) / w.skin - select(0.0, 0.6 * (p - 2.0) * (p - 2.0), p > 2.0), -p * p, p < 1.0)) * lump / up;
  var above = d * up * hd_over(p, w.skin);
  if (h.haze > 0.0 && p > 0.8) { let w2 = h.fold * h.fold; let m = 1.0 - h.wisps + h.wisps * exp(-o.x * o.x / w2) * sqrt(1.0 + 2.0 / w2); let e = max(1.0 - p * p / 16.0, 0.0); let thin = h.haze * exp(-3.0 * (p - 1.0) - select(0.0, 1.5 * (p - 2.0) * (p - 2.0), p > 2.0)) * m * min((p - 0.8) * 5.0, 1.0) * e * e; d += thin; above += thin / 3.0; }
  return vec2f(d, above) * k;
}
// four-velocity t, r, phi: a circle outside the last stable orbit, free fall inside
fn hd_velocity(h: HoleDisc, r: f32, nz: f32) -> vec3f {
  let c2 = nz * nz; let s2 = max(1.0 - c2, 1e-12); let a = h.a; let S = r * r + a * a * c2; let D = r * r - 2.0 * r + a * a; let tt = 2.0 * r / S - 1.0; let tp = -2.0 * a * r * s2 / S; let pp = (r * r + a * a + 2.0 * a * a * r * s2 / S) * s2; let Rc = r * sqrt(s2);
  if (Rc >= h.ri) { let om = 1.0 / (Rc * sqrt(Rc) + a); let n = -(tt + 2.0 * tp * om + pp * om * om); if (n > 1e-3) { let u = inverseSqrt(n); return vec3f(u, 0.0, u * om); } }
  let s = h.ri * sqrt(h.ri); let d = sqrt(1.0 - 3.0 / h.ri + 2.0 * a / s); let E = (1.0 - 2.0 / h.ri + a / s) / d; let L = sqrt(h.ri) * (1.0 - 2.0 * a / s + a * a / (h.ri * h.ri)) / d; let q = tt * pp - tp * tp;
  let ut = (-E * pp - L * tp) / q; let up = (E * tp + L * tt) / q; let e = -(tt * ut * ut + 2.0 * tp * ut * up + pp * up * up) - 1.0;
  if (e < 0.0) { let om = up / ut; let u = inverseSqrt(max(-(tt + 2.0 * tp * om + pp * om * om), 1e-6)); return vec3f(u, 0.0, u * om); }
  return vec3f(ut, -sqrt(e * D / S), up);
}
// The skin's light against a black body: ln w, ln f, u of w B(fT) (1 - u + u mu) / (1 - u/2), read between the points of its grid (model.rs, law_at)
fn hd_law(row: u32, h: HoleDisc, lr: f32, lt: f32) -> vec3f {
  let x = clamp((lr - h.lr0) / (h.dlr * (HD_RADII - 1.0)) * f32(HD_LAW_R - 1u), 0.0, f32(HD_LAW_R) - 1.001); let y = clamp((lt - 5.703782474656201) / 13.815510557964274 * f32(HD_LAW_T - 1u), 0.0, f32(HD_LAW_T) - 1.001);
  let i = row + HD_LAW + u32(x) * HD_LAW_T + u32(y); let f = fract(y); return mix(mix(rows[i].xyz, rows[i + 1u].xyz, f), mix(rows[i + HD_LAW_T].xyz, rows[i + HD_LAW_T + 1u].xyz, f), fract(x));
}
// ln of the temperature the light is read at, and what that light is multiplied by (model.rs, source). above: depth of gas over the place; lt: ln T of the gas there
fn hd_source(row: u32, h: HoleDisc, g: HdRow, lr: f32, above: f32, lt: f32) -> vec2f {
  let tm = exp(g.tau); let a = hd_law(row, h, lr, lt); let u = a.z; let t = min(above, min(tm, 6.0)); let b = ((1.0 - u) + u * t * (1.0 - 0.5 * t / max(tm, 1e-9))) / (1.0 - 0.5 * u); let fl = (1.0 - u / 3.0) / (1.0 - 0.5 * u);
  let dl = 0.25 * log((1.0 + g.extra * fl / b) / (((1.0 - u) * g.q.x + u * g.q.y) / (1.0 - u / 3.0) + g.extra * g.q.x)); return vec2f(lt + dl + a.y, exp(a.x) * b);      // hotter where thin, so that the light leaving a flat layer is the heat made in it
}

// ---- what the host calls ----
// The store's cell: polar, x round the disc and slanted along the arms, y ln r, z height over the local height. half: half a cell
fn hole_disc_fill(row: u32, uvw: vec3f, half: vec3f) -> vec4f {
  let h = hole_disc_head(row); let lr = mix(h.in_, h.out_, uvw.y); let q = h.reach * (2.0 * uvw.z - 1.0); let w = hd_row(row, h, lr); let hr = exp(w.h - lr);
  let o = hd_fields(row, h, lr, uvw.x * HD_TP - h.shear * (lr - h.in_), q * hr, vec2f(2.0 * half.x * HD_TP, 2.0 * half.y * (h.out_ - h.in_)), 4.0 * h.reach * half.z * hr, 0.0);
  let heat = 0.55 * o.z - 0.45 * o.x + 0.70 * o.y;
  return vec4f(min(hd_dense(h, w, lr, q, o) * clamp((h.reach - abs(q)) * 3.0, 0.0, 1.0), 6e4), w.spread * heat - w.q.z * (1.0 - o.w), 0.0, 0.0);      // second: change of ln T, with the T^4 of spots too small for a cell
}
fn hole_disc_at(row: u32, w: Way, fp: f32) -> Medium {
  var m: Medium; let h = hole_disc_head(row); let r = length(w.p); let n = w.p / r; let Rc = max(length(w.p.xy), h.edge); let lr = log(Rc); if (lr >= h.out_ || r < h.edge) { return m; }
  let g = hd_row(row, h, lr); let H = exp(g.h); let q = w.p.z / H; if (abs(q) >= h.reach) { return m; }
  let v = (lr - h.in_) / (h.out_ - h.in_); let late = w.delay - store_age(row, vec3f(0.0, v, 0.5));      // the store shows the gas as it was when this slice was made: turned back by the light's way, on by the slice's age
  // Whole: the pattern itself, as the study marches it. The store's cells are wider than most threads of a thin disc, and an even haze hides and shines more than threads with gaps.
  var got = vec2f(0.0); var over = -1.0;
  if (HD_WHOLE) {
    let o = hd_fields(row, h, lr, atan2(w.p.y, w.p.x) + w.delay / (Rc * sqrt(Rc) + h.a), w.p.z / Rc, vec2f(0.0), 0.0, fp / r);
    let gas = hd_gas(h, g, lr, q, o); over = gas.y;
    got = vec2f(gas.x, g.spread * (0.55 * o.z - 0.45 * o.x + 0.70 * o.y) - g.q.z * (1.0 - o.w));
  } else {
    got = store_read(row, vec3f((atan2(w.p.y, w.p.x) + late / (Rc * sqrt(Rc) + h.a) + h.shear * (lr - h.in_)) / HD_TP, v, 0.5 * q / h.reach + 0.5), fp / r * store_cells(row).y / (h.out_ - h.in_)).xy;
  }
  let x = got.x;
  if (x < 6e-5) { return m; } let k = x * exp(g.k); let u = hd_velocity(h, r, n.z); let nu = max(u.x + w.spin * u.z + dot(w.d, n) * r / (r - 2.0) * u.y, 1e-3);   // shift by the gas's own speed; the r / (r - 2) holds for a hole without spin
  let s = hd_source(row, h, g, lr, select(k * hd_over(abs(q), g.skin), over * exp(g.k), over >= 0.0) * H, g.t + got.y); let ext = k * nu;
  m.ext = vec3f(ext); m.glow = ext * s.y * planck(s.x - log(nu * w.energy)); return m;
}
// never less than the most opaque and brightest place in a box; 0 where no gas can be
fn hole_disc_most(row: u32, mid: vec3f, half: vec3f) -> vec2f {
  let h = hole_disc_head(row); let lo = max(abs(mid) - half, vec3f(0.0)); let hi = abs(mid) + half; let rmax = min(length(hi.xy), exp(h.out_)); let rmin = max(length(lo.xy), h.edge); if (rmin >= rmax) { return vec2f(0.0); }
  let a = hd_row(row, h, log(rmin)); let b = hd_row(row, h, log(rmax)); let thick = max(exp(a.h) / rmin, exp(b.h) / rmax) * rmax; if (lo.z > h.reach * thick) { return vec2f(0.0); }   // height over r falls outwards, or stays
  let ext = 6e4 * exp(max(a.k, b.k)) * 10.0; let c = planck(max(a.t, b.t) + 1.5); return vec2f(ext, ext * max(c.x, max(c.y, c.z)));
}
// the length along this way in which the gas changes about e-fold: its height, longer at a slant; HD_FLAT of the radius across the strands, which lie along
// azimuth + shear ln r; four times that along them. Longer ones step over whole strands, and the picture turns sandy
// how fast this way crosses the strands, in ln r for each s
fn hole_disc_across(row: u32, w: Way) -> f32 {
  let h = hole_disc_head(row); let Rc = max(length(w.p.xy), h.edge); return abs(dot(w.p.xy, w.d.xy) + (w.p.x * w.d.y - w.p.y * w.d.x) / h.shear) / (Rc * Rc);
}
// for the study's walk: height of the disc here, how many heights up, and how fast the way climbs through them for each radian swept
fn hole_disc_walk(row: u32, w: Way) -> vec3f {
  let h = hole_disc_head(row); let r = length(w.p); let H = exp(hd_row(row, h, log(max(length(w.p.xy), h.edge))).h); let rise = abs(w.d.z - w.p.z * dot(w.d, w.p) / (r * r)) + abs(w.p.z * dot(w.d, w.p)) / (r * r); return vec3f(H, abs(w.p.z) / H, max(rise * w.rate, 0.02 * r));
}
fn hole_disc_how(row: u32) -> vec2f { let h = hole_disc_head(row); return vec2f(h.stride, h.most); }   // a step, in heights, and the most optical depth in one
fn hole_disc_reach(row: u32) -> f32 { return hole_disc_head(row).reach; }
const HD_FLAT = 0.0085;   // strands lie .015 to .03 apart in ln r; at .05 they showed as stripes from a low angle
fn hole_disc_stride(row: u32, w: Way, fp: f32) -> f32 {
  let h = hole_disc_head(row); let r = length(w.p); let lr = log(max(length(w.p.xy), h.edge)); let H = exp(hd_row(row, h, lr).h); let slant = abs(w.d.z) + abs(dot(w.d, w.p)) / r * H / r; let Rc = max(length(w.p.xy), h.edge); let away = dot(w.p.xy, w.d.xy) / (Rc * Rc); let round = (w.p.x * w.d.y - w.p.y * w.d.x) / (Rc * Rc);   // of ln r and azimuth, for each s
  return min(H / max(slant, 1e-4), HD_FLAT / max(abs(away + round / h.shear), 0.25 / r));
}
