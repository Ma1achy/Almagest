// Appended to disc-march.wgsl. Writes the gas of one moment into one volume, so that the march needs one read of it a sample. Axes: azimuth slanted
// along the arms, ln r, z/H from -REACH to REACH. Only smooth things are stored, 8 bits each (see pack_gas); the steep profile in height is worked out at each sample, or it would
// show the cells as teeth. Light scattered by free electrons is left out: nothing for this cool disc, but hot discs will need it. Turning is an angle for each radius when it is read, so this runs again only as the pattern ages.
@group(0) @binding(12) var vol: texture_storage_3d<rgba8unorm, write>;
const REACH = 3.6;

fn tame(v: f32) -> f32 { let x = v * v / 10.24; return v / pow(1.0 + x * x * x, 1.0 / 6.0); }

// every octave (swirl.py `fields`). back: how long before the moment of the clocks the light left; must stay well under the life of a patch (7 GM/c^3 at the inner edge),
// so the way to the camera is never part of it: the clocks hold the time of the disc, not that of the camera. foot: a pixel over r; cell: a cell of the volume, across which the arms are already straight; cz: its height over r
fn fields(lr: f32, phi: f32, zr: f32, back: f32, foot: f32, cell: f32, cz: f32) -> vec4f {
  let b = lr / BAND; let j = floor(b); var f = b - j; f = f * f * (3.0 - 2.0 * f); let Om = 1.0 / (exp(1.5 * lr) + P.g1.z); let noct = i32(P.f4.y); let sl = P.f4.z; let b0 = P.x2.w; let two = sqrt(b0 * b0 + exp2(-2.0 * sl));
  var tot = 0.0; var tof = 0.0; for (var e = 0; e < noct; e++) { let g0 = select(1.0, b0 * b0, e == 0); tot += g0 * exp2(-2.0 * sl * f32(e)); tof += g0 * exp2(-2.0 * P.f3.w * f32(e)); }
  var s = vec4f(0.0); var full = 1e-12;
  for (var q = 0; q < 2; q++) {
    let wb = select(cos(0.5 * PI * f), sin(0.5 * PI * f), q == 1); if (wb < 1e-3) { continue; }
    for (var l = 0; l < 2; l++) {
      let c = bands[(i32(j) + q - BANDLO) * 2 + l]; var age = c.x - back; var sd = u32(c.z); if (age < 0.0) { age += c.y; sd = u32(c.w); }
      let w = wb * sin(PI * age / c.y); if (w < 1e-3) { continue; }
      let turns = age * Om / TP; let born = P.f2.x * (0.7 + 0.6 * f32((sd * 7919u) & 1023u) / 1023.0); var y0 = (phi - Om * age + born * lr) / TP; y0 -= floor(y0);
      let sh = born + TP * 1.5 * turns; let st = sqrt(sq(P.x2.x) + sh * sh); let ease = P.x2.y * st; let fine_ = max(max(sqrt(foot * foot * st * st + ease * ease), cell * sqrt(sq(P.x2.x) + sq(sh - P.m0.z))), cz * st / P.f0.z); var x0 = lr / TP * P.x2.x; let ny = max(floor(P.f4.x * (0.8 + 0.8 * f32((sd * 6271u) & 1023u) / 1023.0) + 0.5), 3.0); let z0 = (zr - P.f0.y * turns) * st / (TP * P.f0.z);
      if (P.x1.w > 0.0) { x0 += P.x1.w * zr / TP * P.x2.x * (0.6 + 0.5 * noise(vec3f(x0 * ny * 1.7 + 41.3, y0 * ny, 7.7), u32(ny), sd + 55u)) * select(-1.0, 1.0, (sd & 1u) == 1u); }
      var dx = 0.0; var dy = 0.0; var big = 0.0; var rough = 1.0;
      for (var e = 0; e < noct; e++) { full += sq(w * clamp(1.5 - 2.2 * ease * ny * exp2(f32(e)) / TP, 0.0, 1.0) * exp2(-sl * f32(e)) * select(1.0, b0, e == 0)); }
      for (var e = 0; e < noct; e++) {
        let N = u32(ny) << u32(e); let Nf = f32(N); let fe = f32(e); let fd = clamp(1.5 - 2.2 * fine_ * Nf / TP, 0.0, 1.0); if (fd <= 0.0) { break; }
        var v = noise(vec3f((x0 + dx) * Nf + 17.3 * fe, (y0 + dy) * Nf, z0 * Nf + 5.1 * fe), N, sd + 131u * u32(e)); let first = select(1.0, b0, e == 0); let am = exp2(-sl * fe) * first;
        if (e == 2) { rough = exp(P.f2.y * big / two - P.f2.y * P.f2.y); }
        let g = rough * (0.815 - abs(v)) * 1.725; if (e >= 2) { v *= rough; }
        s += w * fd * vec4f(am * v, exp2(-P.f3.w * fe) * g * first, 0.0, w * am * am * fd); if (e < 2) { big += am * v * fd; }
        if (e < 3) { dx += P.f0.x * v / Nf / st; dy += P.f0.x * noise(vec3f(x0 * Nf + 91.7, y0 * Nf, z0 * Nf + 3.3), N, sd + 977u + u32(e)) / Nf; }
      }
      s.z += w * big;
    }
  }
  return vec4f(tame(s.x / sqrt(tot)), tame(s.y / sqrt(tof)), tame(s.z / two), max(1.0 - s.w / full, 0.0));
}

// ln of local thickness, ln of density factor (contrast, rim), ln T of the source over the smooth one, limb darkening
fn pack_gas(h: f32, w: f32, dT: f32, u: f32, id: vec3u) -> vec4f {
  let j = (f32(hash(id.x, id.y, id.z, 3u) & 0xffffu) / 65536.0 - 0.5) / 255.0; return clamp(vec4f((h + 1.4) / 2.8, (w + 14.0) / 20.0, (dT + 1.6) / 4.0, u) + j, vec4f(0.0), vec4f(1.0));
}

@compute @workgroup_size(4, 4, 4)
fn bake(@builtin(global_invocation_id) id0: vec3u) {
  let n = textureDimensions(vol); let id = id0 + vec3u(0u, P.size.x, 0u); if (id.y >= n.y || id.z >= n.z) { return; }                       // rows from size.x on: a bake can be spread over frames
  let lr = P.m0.x + (P.m0.y - P.m0.x) * (f32(id.y) + 0.5) / f32(n.y); let ph = (f32(id.x) + 0.5) / f32(n.x) * TP - P.m0.z * (lr - P.m0.x); let q = REACH * (2.0 * (f32(id.z) + 0.5) / f32(n.z) - 1.0); let a = abs(q);
  let w = row(lr); let r = exp(lr); let z = q * exp(w.a.y); let cell = max(TP / f32(n.x), (P.m0.y - P.m0.x) / f32(n.y)); let cz = 2.0 * REACH / f32(n.z) * exp(w.a.y) / r;
  let o = fields(lr, ph, z / r, 0.0, P.eye.w * max(P.bx.w - r, 0.2 * P.bx.w) / r, cell, cz); let x = (P.f3.x - lr) / P.f3.y + P.f3.z * (o.z + 0.6 * o.x) - 0.25 * max(a - 0.8, 0.0);
  let k = select(1.0, exp(-P.x0.w * sq(1.0 - x)), x < 1.0); let h = P.f2.z * (1.8 - 0.8 * k) * o.z + 0.07 * o.x + log(0.55 + 0.45 * k); let s = P.f1.x + (w.a.w * (1.6 - 0.6 * k) - P.f1.x) * clamp(a / exp(h) / 0.9 - 0.2 + (1.0 - k), 0.0, 1.0);
  let c = log(max(amount(o, s) * k, 1e-9)); if (c < -13.0) { textureStore(vol, id, vec4f(0.0)); return; }
  let e = source(lr, ph, q, z / sqrt(r * r + z * z), 1.0, w, gas_at(lr, z, w, o)); textureStore(vol, id, pack_gas(h, c, e.x - w.a.x, e.y, id));
}

// next coarser level: 2 x 2 in azimuth and radius, never in height. Mass is kept, and so is the light at shift 1 (mean of density x source, not product of means)
@group(0) @binding(16) var from_: texture_3d<f32>;
@compute @workgroup_size(4, 4, 4)
fn halve(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(vol); if (any(id >= n)) { return; } let T0 = row(P.m0.x + (P.m0.y - P.m0.x) * (f32(id.y) + 0.5) / f32(n.y)).a.x; var h = 0.0; var m = 0.0; var b = 0.0; var t = 0.0; var u = 0.0; var c = 0.0;
  for (var k = 0u; k < 4u; k++) { let v = textureLoad(from_, vec3u(id.xy * 2u + vec2u(k & 1u, k >> 1u), id.z), 0); if (v.y < 0.02) { continue; } let rho = exp(v.y * 20.0 - 14.0); let dT = v.z * 4.0 - 1.6; let l = rho * lut(T0 + dT).y; m += rho; b += l; t += l * dT; h += v.x; u += v.w; c += 1.0; }
  if (c == 0.0) { textureStore(vol, id, vec4f(0.0)); return; } let dT = t / b; textureStore(vol, id, pack_gas(h / c * 2.8 - 1.4, log(0.25 * m), dT + log(b / (m * lut(T0 + dT).y)) / max(slope(T0 + dT), 1.0), u / c, id));
}
