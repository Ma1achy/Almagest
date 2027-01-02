struct Page { c: vec3f, texel: f32, e: vec3f, r: f32, n: vec3f, size: u32, ga: vec4f,   gai: vec4i, gb: vec4f, clock: vec4f, last_clock: f32, least_km: f32, pad: vec2f, grown: array<vec4f, GROWN> };
const PI = 3.14159265;
@group(0) @binding(0) var<uniform> P: Page;
fn at_(i: f32, j: f32) -> vec3f { let h = f32(P.size) * 0.5; let x = vec2f(i + 0.5 - h, j + 0.5 - h) * P.texel / P.r; let t = length(x); let k = select(sin(t) / max(t, 1e-9), 1.0, t < 1e-6); return normalize(P.c * cos(t) + P.e * (x.x * k) + P.n * (x.y * k)); }

// source: core/physics/frames/stand.ts, east at the poles by the zero meridian.
fn east_of(d: vec3f) -> vec3f {
  if (d.x == 0.0 && d.y == 0.0) { return vec3f(0.0, 1.0, 0.0); }
  return vec3f(-d.y, d.x, 0.0) / max(length(d.xy), 1e-9);
}

// source: grow.rs Hold::has and spot, chord distance avoids loss of precision at small angles.
fn covers(cover: vec4f, at: vec3f) -> bool {
  return length(at - cover.xyz) < cover.w;
}
fn storm_held(at: vec3f) -> bool {
  // #place grownStorms
}
