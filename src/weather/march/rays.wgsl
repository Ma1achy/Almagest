// Follows march.wgsl, for the check against the old program. In: way 3, grain; out: ten bands on the way, what is left of each to the ground or beyond, km to the ground, steps, depth of cloud.
struct Eye { at: vec4f }   // the eye in this frame; w: a pixel, rad
@group(0) @binding(7) var<uniform> eye: Eye;
@group(0) @binding(8) var<storage, read_write> rays: array<vec4f>;    // six a ray
@compute @workgroup_size(1) fn trace(@builtin(global_invocation_id) g: vec3u) {
  let i = 6u * g.x; if (i >= arrayLength(&rays)) { return; } let q = rays[i]; let r = ray(eye.at.xyz, q.xyz, eye.at.w, q.w); let c = exp(-r.cloud);
  rays[i] = r.light.a; rays[i + 1u] = r.light.b; rays[i + 2u] = vec4f(r.light.c, r.left.a.xy * c); rays[i + 3u] = vec4f(r.left.a.zw, r.left.b.xy) * c; rays[i + 4u] = vec4f(r.left.b.zw, r.left.c) * c; rays[i + 5u] = vec4f(r.ground, f32(r.steps), r.cloud, 0.0);
}
