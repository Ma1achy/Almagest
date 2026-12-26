// Dust between the planets: engine/body/zodiac.ts for the graphics card, which explains it. In the trace only where the system has a record.
@group(0) @binding(24) var<uniform> zodi: array<vec4f, 149>;   // 1 + 4 clouds of ZODI_ROWS
const ZODI_HEAT = 32u;
const ZODI_STEPS = 24u;
const ZODI_HEAD = 5u;
const ZODI_ROWS = 37u;
const ZODI_PHASE_SUM = 0.0; // set by zodiac.ts

fn zodi_phase(c: f32) -> f32 {
  let a = acos(clamp(c, -1.0, 1.0));
  return max(0.0, -0.942 + 0.121 * a + exp(-0.165 * a)) / ZODI_PHASE_SUM;
}
fn zodi_density(r: f32, z: f32) -> f32 {
  let zeta = abs(z) / max(r, 1e-9);
  let g = select(zeta - 0.0945, zeta * zeta / 0.378, zeta < 0.189);
  return 1.13e-7 * pow(r, -1.34) * exp(-4.14 * pow(g, 0.942));
}
fn zodi_asinh(x: f32) -> f32 { return sign(x) * log(abs(x) + sqrt(x * x + 1.0)); }
// Light per steradian from the eye to `far` (km) along the unit vector d.
fn zodi_light(d: vec3f, far: f32) -> vec3f {
  let count = min(bitcast<u32>(zodi[0].x), 4u);
  let stars = min(bitcast<u32>(zodi[0].y), arrayLength(&sources));
  let rows = u32(sqrt(f32(arrayLength(&pairs))) + 0.5);
  var sum = vec3f(0.0);
  for (var k = 0u; k < count; k++) {
    let o = 1u + k * ZODI_ROWS;
    let c = zodi[o];
    let pole = zodi[o + 1u];
    let edge = zodi[o + 2u];
    let albedo = zodi[o + 3u].xyz;
    let size = pole.w;
    let middle = dot(c.xyz, d);
    let side = c.xyz - middle * d;
    let b2 = dot(side, side);
    let half2 = edge.y * edge.y * size * size - b2;
    if (half2 <= 0.0) { continue; }
    let begin = max(0.0, middle - sqrt(half2));
    let end = min(far / KM_PER_AU, middle + sqrt(half2));
    if (end <= begin) { continue; }
    let w = max(sqrt(b2), edge.x * size);
    let u0 = zodi_asinh((begin - middle) / w);
    let du = (zodi_asinh((end - middle) / w) - u0) / f32(ZODI_STEPS);
    for (var i = 0u; i < ZODI_STEPS; i++) {
      let u = u0 + (f32(i) + 0.5) * du;
      let s = w * 0.5 * (exp(u) - exp(-u));
      let p = (s * d - side) / size;
      let r = length(p);
      if (r < edge.x || r > edge.y) { continue; }
      let z = dot(p, pole.xyz);
      let tau = c.w * zodi_density(max(sqrt(max(r * r - z * z, 0.0)), 0.05 * r), z) / size * w * 0.5 * (exp(u) + exp(-u)) * du;
      let x = clamp(log(r / edge.x) / edge.z * f32(ZODI_HEAT - 1u), 0.0, f32(ZODI_HEAT) - 1.001);
      let h = u32(x);
      var light = mix(zodi[o + ZODI_HEAD + h].xyz, zodi[o + ZODI_HEAD + h + 1u].xyz, x - f32(h));
      for (var j = 0u; j < stars; j++) {
        // The star from the eye: the ball of its row.
        for (var q = 0u; q < min(rows, view.balls); q++) {
          if (balls[q].id != sources[j].body) { continue; }
          let v = (middle + s) * d - balls[q].dir * (balls[q].dist / KM_PER_AU);
          let v2 = max(dot(v, v), 1e-9);
          light += albedo * sources[j].flux / v2 * zodi_phase(-dot(v, d) / sqrt(v2));
        }
      }
      sum += tau * light;
    }
  }
  return sum;
}
