// The web of matter as a labelled view: how much matter lies along each line and how hot its gas is. By line from cloud/early-universe web_view.py (_own, _source, gas_colour),
// scenes.py (_web) and flight.py (picture). Matter is carried by the displacement of the engine's own field, one block of 16 Mpc at a time, and laid down with a width matched to
// how far it has been stretched; what belongs to a halo falls onto it. Lengths in comoving Mpc from the block's low corner.
struct Block {
  corner: vec4f,              // of the block from the eye; w: lattice step
  right: vec4f, up: vec4f, ahead: vec4f, // rows of the view; w: half width and half height of the image, focal length in its points
  reach: vec4f,               // near, far, fade, softness
  most: vec4f,                // largest displacement in the stored numbers; w: 1 when haloes gather matter
  count: vec4u,               // points a side of the block, steps between the points used, samples a side of a cell, haloes
  image: vec4u,               // width, height, first row of cells, rows of cells
  mean: vec4f,                // mean displacement of the block
}
@group(0) @binding(0) var<uniform> b: Block;
@group(0) @binding(1) var<storage, read> stored: array<vec2u>;       // 39 a side from point -3: x and y, z, 16 bits each
@group(0) @binding(2) var<storage, read> halos: array<array<vec4f, 3>>; // first place and radius; place now and edge; temperature
@group(0) @binding(3) var<storage, read_write> moved: array<vec4f>;  // 66 a side from point -1: where each point is now, and its halo
@group(0) @binding(4) var<storage, read_write> sums: array<atomic<u32>>; // matter and matter times heat, coarser images behind finer ones

const SIDE = 39;
fn coarse(p: vec3i) -> vec3f {
  let q = stored[u32(((p.x + 3) * SIDE + p.y + 3) * SIDE + p.z + 3)];
  return b.mean.xyz + b.most.xyz * vec3f(unpack2x16snorm(q.x), unpack2x16snorm(q.y).x);
}
// Six-point interpolation half way between two points.
const SIX = array<f32, 6>(3. / 256., -25. / 256., 150. / 256., 150. / 256., -25. / 256., 3. / 256.);
@compute @workgroup_size(4, 4, 4)
fn cs_move(@builtin(global_invocation_id) id: vec3u) {
  let m = b.count.x + 2u; if (any(id >= vec3u(m))) { return; }
  let p = vec3i(id) - 1; var d = vec3f(0.);
  if (b.count.x == 32u) { d = coarse(p); } else {
    let c = vec3i(floor(vec3f(p) / 2.)); let odd = p - 2 * c;
    let lo = select(vec3i(0), vec3i(-2), odd == vec3i(1)); let hi = select(vec3i(0), vec3i(3), odd == vec3i(1));
    for (var x = lo.x; x <= hi.x; x++) { let wx = select(1., SIX[x + 2], odd.x == 1);
      for (var y = lo.y; y <= hi.y; y++) { let wy = wx * select(1., SIX[y + 2], odd.y == 1);
        for (var z = lo.z; z <= hi.z; z++) { d += wy * select(1., SIX[z + 2], odd.z == 1) * coarse(c + vec3i(x, y, z)); } } }
  }
  let at = vec3f(p) * b.corner.w; var own = -1.; var big = 0.;
  for (var i = 0u; i < b.count.w; i++) { let h = halos[i][0]; let e = at - h.xyz; if (h.w > big && dot(e, e) < h.w * h.w) { big = h.w; own = f32(i); } }
  moved[(id.x * m + id.y) * m + id.z] = vec4f(d, own);
}
fn moved_at(p: vec3i) -> vec4f { let m = i32(b.count.x) + 2; return moved[u32(((p.x + 1) * m + p.y + 1) * m + p.z + 1)]; }

fn lay(px: vec2f, r: f32, wt: f32, heat: f32) {
  // Wide spots go to a coarser image, so that none touches many points.
  var at = px + .5; var rp = r; var size = b.image.xy; var base = 0u;
  while (rp > 6.) { base += size.x * size.y; size = (size + 1u) / 2u; at *= .5; rp *= .5; }
  at -= .5; let lo = vec2i(max(ceil(at - 2. * rp), vec2f(0.))); let hi = vec2i(min(floor(at + 2. * rp), vec2f(size) - 1.));
  // the share of the whole spot is the same at every size; light a point is a mean over it
  let n = wt * 3. / (3.14159265 * 4. * r * r);
  for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
    let q = vec2f(vec2i(x, y)) - at; let e = 1. - dot(q, q) / (4. * rp * rp);
    if (e > 0.) { let g = n * e * e; let i = 2u * (base + u32(y) * size.x + u32(x)); atomicAdd(&sums[i], u32(g * 65536. + .5)); atomicAdd(&sums[i + 1u], u32(min(g * heat, 60000.) * 4096. + .5)); }
  } }
}
@compute @workgroup_size(4, 4, 4)
fn cs_lay(@builtin(global_invocation_id) id0: vec3u) {
  let step = i32(b.count.y); let id = vec3i(id0) + vec3i(i32(b.image.z), 0, 0);
  if (any(id * step >= vec3i(i32(b.count.x)))) { return; }
  let p = id * step; let h = b.corner.w * f32(step); let sub = b.count.z; let k = 1. / f32(sub);
  let near = b.reach.x; let far = b.reach.y; let foc = b.ahead.w; let size = vec2f(b.image.xy);
  let o = moved_at(p); let x0 = vec3f(p) * b.corner.w;
  { let c = b.corner.xyz + x0 + o.xyz; let z = dot(b.ahead.xyz, c); if (z < near - 2. * h || z > far + 2. * h) { return; }
    let t = size / 2. / foc; if (abs(dot(b.right.xyz, c)) > (z + 3. * h) * t.x * 1.15 + 3. * h || abs(dot(b.up.xyz, c)) > (z + 3. * h) * t.y * 1.15 + 3. * h) { return; } }
  // Stretching along the three axes: thin in threads, wide in voids.
  var c: array<vec3f, 8>;
  for (var i = 0; i < 8; i++) { c[i] = moved_at(p + step * vec3i(i >> 2, (i >> 1) & 1, i & 1)).xyz; }
  let one = vec3i(1, 0, 0); let s2 = 2. * b.corner.w;
  let g = 1. + vec3f(moved_at(p + one.xyy).x - moved_at(p - one.xyy).x, moved_at(p + one.yxy).y - moved_at(p - one.yxy).y, moved_at(p + one.yyx).z - moved_at(p - one.yyx).z) / s2;
  let a = max(abs(g), vec3f(.18)); let det = a.x * a.y * a.z; let wide = max(.3, max(abs(g.x), max(abs(g.y), abs(g.z))));
  let own = i32(o.w); if (own >= 0 && b.most.w == 0.) { return; }
  for (var s = 0u; s < sub * sub * sub; s++) {
    let f = (vec3f(vec3u(s % sub, s / sub % sub, s / (sub * sub))) + .5) * k;
    let q = x0 + f * h;
    var x = q + mix(mix(mix(c[0], c[4], f.x), mix(c[2], c[6], f.x), f.y), mix(mix(c[1], c[5], f.x), mix(c[3], c[7], f.x), f.y), f.z);
    var heat = .02 / max(det, .05); var r = b.reach.w * h * k * wide;
    if (own >= 0) {
      // Shell order is kept: inner matter of the patch lands inside. It remembers the side it fell in from, so a halo is drawn out along its threads and never a ball.
      let H = halos[own]; let d = q - H[0].xyz; let f_ = length(d) / H[0].w; let m = pow(min(f_, 1.), 3.);
      let y = pow(m, .66) * (.6 + .4 * m); let e = x - H[1].xyz; let rv = H[1].w;
      let u = .45 * d / (max(f_, .05) * H[0].w) + .8 * e / (length(e) + .15 * rv);
      x = H[1].xyz + u * rv * y * 1.15;
      r = max(.20 * rv * max(y * 1.6, .10), .03 * h); heat = H[2].x * (1.25 - min(y, 1.));
    }
    x += b.corner.xyz; let z = dot(b.ahead.xyz, x);
    if (z < near || z > far) { continue; }
    let px = size / 2. + foc * vec2f(dot(b.right.xyz, x), -dot(b.up.xyz, x)) / z - .5; let rp = max(foc * r / z, .75);
    if (any(px < vec2f(-rp)) || any(px > size + rp) || rp > size.x / 5.) { continue; }
    let v = h * k; let q2 = foc / z;
    lay(px, rp, v * v * v * q2 * q2 * min(1., (z - near) / (.35 * near)) * exp(-(z / b.reach.z) * (z / b.reach.z)), heat);
  }
}

// --- the picture -------------------------------------------------------------------------------------------
struct Tone {
  image: vec4f,   // width and height of the image, of the picture
  mean: vec4f,    // mean matter over the depth of view, contrast, how the gas is lifted, how far the gas has melted into its mean
  film: vec4f,    // exposure, colour strength, floor of the lift, how many times the matter was laid down
}
@group(1) @binding(0) var<uniform> t: Tone;
@group(1) @binding(1) var<storage, read> seen: array<u32>;
@group(1) @binding(2) var stars: texture_2d<f32>;
@vertex fn vs_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2. - 1., 1. - f32(i & 2u) * 2., 0., 1.); }
fn level(base: u32, size: vec2u, at: vec2f) -> vec2f {
  let p = at - .5; let i = vec2i(floor(p)); let f = p - floor(p); var o = vec2f(0.);
  // smooth between points: the wide spots of coarse images must not show their squares
  let w = array<vec2f, 4>((1. - f) * (1. - f) * (1. - f) / 6., (4. - 6. * f * f + 3. * f * f * f) / 6., (4. - 6. * (1. - f) * (1. - f) + 3. * (1. - f) * (1. - f) * (1. - f)) / 6., f * f * f / 6.);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    let q = vec2u(clamp(i + vec2i(x, y) - 1, vec2i(0), vec2i(size) - 1)); let j = 2u * (base + q.y * size.x + q.x);
    o += w[x].x * w[y].y * vec2f(f32(seen[j]) / 65536., f32(seen[j + 1u]) / 4096.);
  } }
  return o;
}
fn matter(uv: vec2f) -> vec2f {
  var size = vec2u(t.image.xy); var base = 0u; var o = vec2f(0.);
  for (var l = 0; l < 8; l++) {
    if (l == 0) { let q = min(vec2u(uv * vec2f(size)), size - 1u); let p = uv * vec2f(size) - .5; let i = vec2i(floor(p)); let f = p - floor(p);
      for (var k = 0; k < 4; k++) { let c = vec2u(clamp(i + vec2i(k & 1, k >> 1), vec2i(0), vec2i(size) - 1)); let j = 2u * (c.y * size.x + c.x); let w = mix(1. - f, f, vec2f(f32(k & 1), f32(k >> 1))); o += w.x * w.y * vec2f(f32(seen[j]) / 65536., f32(seen[j + 1u]) / 4096.); } }
    else { o += level(base, size, uv * t.image.xy / f32(1u << u32(l))); }
    base += size.x * size.y; size = (size + 1u) / 2u; if (2u * (base + size.x * size.y) > arrayLength(&seen)) { break; }
  }
  return o;
}
// Brightness is matter, hue is heat: cool blue-violet threads, amber warm gas, pale clusters.
fn hue(T: f32) -> vec3f {
  let q = clamp((log2(max(T, 1e-4)) / log2(10.) + 2.2) / 3.4, 0., 1.);
  let a = vec3f(.10, .17, .50); let b_ = vec3f(.36, .20, .62); let c = vec3f(1., .42, .16); let d = vec3f(1., .86, .70);
  if (q < .4) { return mix(a, b_, q / .4); } if (q < .75) { return mix(b_, c, (q - .4) / .35); } return mix(c, d, (q - .75) / .25);
}
@fragment fn fs_tone(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let raw = mix(matter(pos.xy / t.image.zw) / t.film.w, vec2f(20., .6), t.mean.w);
  var col = raw.x / t.mean.x; let heat = raw.y / t.mean.x / max(col, 1e-9);
  if (t.mean.y > 1.) { col = max(1. + (col - 1.) * t.mean.y, .02); }
  let lift = t.mean.z * pow(log(1. + .9 * max(col - .45, 0.)), 1.25) + t.film.z * col;
  var rgb = hue(heat) * lift;
  rgb = max(rgb + textureLoad(stars, vec2u(pos.xy), 0).rgb, vec3f(0.));
  // film.py develop: colour, a little leak between layers, the film's curve
  let y = dot(rgb, vec3f(.21, .72, .07)); rgb = max(y + (rgb - y) * t.film.y, vec3f(0.));
  rgb = (rgb * .93 + .07 * max(rgb.x, max(rgb.y, rgb.z))) * t.film.x;
  let v = clamp(1. - exp(-rgb * (1. + .35 * rgb) / (1. + .15 * rgb)), vec3f(0.), vec3f(1.));
  return vec4f(select(1.055 * pow(v, vec3f(1. / 2.4)) - .055, 12.92 * v, v <= vec3f(.0031308)), 1.);
}
