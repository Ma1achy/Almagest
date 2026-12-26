// #import ../../kinds/early/shaders/early-noise.wgsl
// One early galaxy from near by, by line from cloud/early-universe galaxy_view.py (_fields, _march; twin: src/kinds/early/young.ts): old stars, young stars, glowing gas, clumps, and dust that dims and scatters once. kpc.
struct Young {
  eye: vec4f,                       // w: steps
  right: vec4f, up: vec4f, ahead: vec4f, // w: width and height of the picture; half height at distance one
  light: array<vec4f, 4>,           // of old stars, young stars, nebula, clumps; w: one over the integral of each density
  dust: vec4f, sky: vec4f,          // dimming, light it scatters; w: one over the integral of the gas; radius of the ball that holds all
  a: vec4f, b: vec4f, c: vec4f,     // length and thickness of the disc, how settled, arms; tangent of their pitch, bar, bulge, its size; its flatness, clumpiness, turbulence, twist
  d: vec4f,                         // how deep dust buries it, half height of all, widest detail, seed
  row: vec4f,                       // first row made now
  clumps: array<vec4f, 52>,         // two rows each: place, size; share, life gone
}
@group(0) @binding(0) var<uniform> g: Young;
@group(0) @binding(1) var picture: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var behind: texture_2d<f32>;   // galaxies far behind
@group(0) @binding(3) var before: texture_2d<f32>;   // star clusters and the nucleus, already dimmed
struct Parts { old: f32, young: f32, nebula: f32, gas: f32, clump: f32 }
fn parts(q0: vec3f, octaves: f32) -> Parts {
  var q = q0; let Rd = g.a.x; let settled = g.a.z; let bulge = g.b.z; let bury = g.d.x; let seed = i32(g.d.w); let bend = .55 * (1. - settled) * Rd;
  // unsettled discs are bent and lopsided
  if (bend > .02 * Rd) { let k = .45 / Rd; q += vec3f(perlin(vec3f(q0.x * k + 3.1, q0.y * k, q0.z * k), seed + 50) * 2., perlin(vec3f(q0.x * k, q0.y * k + 9.2, q0.z * k), seed + 51) * 2., perlin(vec3f(q0.x * k, q0.y * k, 5.5), seed + 52) * 1.1) * bend; }
  let R2 = q.x * q.x + q.y * q.y; let R = sqrt(R2) + 1e-9; let u = R / Rd; let h = g.a.y * Rd * (.75 + .25 * u); var arm = 1.; var armg = 1.;
  if (g.a.w > 0.) {
    let w = fbm(vec3f(q.x * .55 / Rd, q.y * .55 / Rd, 2.2), seed + 60, 2., .6) * .5; var s = cos(g.a.w * (atan2(q.y, q.x) - log(u + .12) / g.b.x - g.c.w) + w * 1.6);
    let far = u / 4.2; let amp = min(1., u / .7) * exp(-far * far * far * far); s += .25 * s * abs(s); arm = 1. + .30 * amp * s; armg = exp(1.9 * amp * (1. - .8 * bury) * (s - .6));
  }
  var disc = exp(-sqrt(R2 + .01 * Rd * Rd) / Rd); if (u > 3.6) { disc *= exp(-.55 * (u - 3.6) - .3 * (u - 3.6) * (u - 3.6)); }
  let ch = cosh(min(abs(q.z) / h, 20.)); var o = Parts((1. - bulge) * disc / (ch * ch * h) * arm / (12.5663706 * Rd * Rd), 0., 0., 0., 0.);
  if (g.b.y > 0.) { let L = 1.1 * Rd; let c = cos(g.c.w); let s = sin(g.c.w); let e = vec3f((q.x * c + q.y * s) / L, (q.y * c - q.x * s) / (.32 * L), q.z / (.28 * L)); o.old += g.b.y * (1. - bulge) * .7 * exp(-1.6 * dot(e, e)) / (.32 * .28 * L * L * L * 2.75); }
  let rb = g.b.w; let rs = sqrt(R2 + (q.z / g.c.x) * (q.z / g.c.x)); let far_out = rs + rb; o.old += bulge * rb / (6.28318531 * g.c.x) / (rs + .03 * rb) / (far_out * far_out * far_out);
  // gas: a thinner, wider layer with a lognormal of turbulence
  let hg = h * (.35 + .45 * (1. - settled) + 1.7 * bury); let vg = exp(-.5 * (q.z / hg) * (q.z / hg)) / hg; if (vg * hg < 1e-4) { return o; }
  let k = 1. / (.42 * Rd * (.5 + .8 * g.c.y)); let sh = settled * 1.1 * log(u + .3); let x = (q.x * cos(sh) - q.y * sin(sh)) * k; let y = (q.x * sin(sh) + q.y * cos(sh)) * k; let z = q.z * k;
  let q1 = perlin(vec3f(x * .7, y * .7, z), seed + 1); let q2 = perlin(vec3f(x * .7 + 5.2, y * .7 + 1.3, z), seed + 2);
  let n = fbm(vec3f(x + q1 * .8, y + q2 * .8, z * 1.4), seed + 3, octaves, .62); let r = ridge(vec3f((x + q2 * .6) * 1.3, (y + q1 * .6) * 1.3, z * 1.8), seed + 20, max(octaves - .5, 1.), .62);
  var dg = exp(-u / 1.5) * vg * (1. - .8 * exp(-(u / .45) * (u / .45)) * select(0., settled, bulge > .1)); if (u > 3.2) { dg *= exp(-.8 * (u - 3.2) * (u - 3.2)); }
  if (settled < .75) { let cav = perlin(vec3f(x * .55 + 11., y * .55, z * .55), seed + 77); dg *= 1. - (1. - settled / .75) * .97 / (1. + exp(-(cav - .02) * 16.)); }
  let sg = g.c.z; var gas = dg * exp(sg * n - .5 * sg * sg) * (.35 + .5 * bury + 2.6 * r * r) * armg; var hole = 1.; o.young = dg * exp(1.4 * (sg * n - .7 * sg * sg)) * pow(armg, 1.4) * (.25 + 2.2 * r) * exp(-u / 3.);
  for (var i = 0; i < 26; i++) {
    let c = g.clumps[2 * i]; let w = g.clumps[2 * i + 1]; let s = c.w;
    // no clump is thicker than the layer it formed in
    let fl = max(1., s / (1.3 * h * (1. - .75 * bury))); let e = vec3f(q.xy - c.xy, (q.z - c.z * (1. - .85 * bury)) * fl); var d2 = dot(e, e) / (s * s); if (d2 > 40.) { continue; }
    // ragged edge: threads reach out, bays cut in
    d2 *= exp(.9 * (.38 - r) + .22 * n); let s3 = s * s * s; let b = w.x * fl / (15.75 * s3) * exp(-.5 * d2) * (.35 + 2. * r * r + .25 * exp(.8 * n)); let d = sqrt(d2); o.clump += b;
    let skin = (d - 1.6 - .7 * w.y) / .75; let shell = (d - 2. - .7 * w.y) / .8; o.nebula += b * .6 + w.x / (30. * s3) * exp(-skin * skin) * (.05 + 3.5 * r * r); hole *= 1. - .8 * (1. - .85 * bury) * exp(-.5 * d2 / 1.6); gas += (.22 + 1.6 * bury * bury) * w.x / (30. * s3) * exp(-shell * shell) * (.1 + 3. * r * r);
  }
  o.gas = gas * hole; return o;
}
@compute @workgroup_size(8, 8)
fn cs_young(@builtin(global_invocation_id) id0: vec3u) {
  let id = vec2u(id0.x, id0.y + u32(g.row.x)); let size = textureDimensions(picture); if (any(id >= size)) { return; }
  let tan = g.ahead.w; let p = (vec2f(id) + .5) / vec2f(size); let d = normalize(g.ahead.xyz + (2. * p.x - 1.) * tan * f32(size.x) / f32(size.y) * g.right.xyz + (1. - 2. * p.y) * tan * g.up.xyz);
  var left = vec3f(1.); var sum = vec3f(0.); let b = dot(g.eye.xyz, d); let q = b * b - dot(g.eye.xyz, g.eye.xyz) + g.sky.w * g.sky.w;
  if (q > 0.) {
    var t0 = max(-b - sqrt(q), 0.); var t1 = -b + sqrt(q); if (abs(d.z) > 1e-6) { let e = (-g.d.y - g.eye.z) / d.z; let f = (g.d.y - g.eye.z) / d.z; t0 = max(t0, min(e, f)); t1 = min(t1, max(e, f)); }
    let steps = u32(g.eye.w); let dt = (t1 - t0) / f32(steps); let start = f32(hash(vec3i(vec2i(id), 0), 7)) / 4294967296.;
    for (var i = 0u; i < steps && dt > 0.; i++) {
      let t = t0 + (f32(i) + start) * dt; let x = g.eye.xyz + t * d; let foot = max(t * tan * 2. / f32(size.y), dt * .5); let o = parts(x, clamp(log2(g.d.z / foot) - .5, 1.5, 8.));
      let ka = o.gas * g.dust.w * g.dust.xyz;
      // light of the smooth disc scattered once by the dust
      let em = o.old * g.light[0].w * g.light[0].xyz + o.young * g.light[1].w * g.light[1].xyz + o.nebula * g.light[2].w * g.light[2].xyz + o.clump * g.light[3].w * g.light[3].xyz + .45 * ka * g.sky.xyz * exp(-length(x.xy) / g.a.x);
      let tr = exp(-ka * dt);
      // exact for a uniform step: a thick one shows only its face
      sum += left * em * select(vec3f(dt), (1. - tr) / max(ka, vec3f(1e-30)), ka * dt > vec3f(1e-4)); left *= tr; if (left.y < 1e-3) { break; }
    }
  }
  sum += textureLoad(behind, id, 0).rgb * left + textureLoad(before, id, 0).rgb; textureStore(picture, id, vec4f(sum, dot(left, vec3f(1. / 3.))));
}
