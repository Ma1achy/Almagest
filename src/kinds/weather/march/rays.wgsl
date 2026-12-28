struct Eye { at: vec4f }
@group(0) @binding(7) var<uniform> eye: Eye;
@group(0) @binding(8) var<storage, read_write> rays: array<vec4f>;
@compute @workgroup_size(1) fn trace(@builtin(global_invocation_id) g: vec3u) {
  let i = 6u * g.x; if (i >= arrayLength(&rays)) { return; } let q = rays[i]; let r = ray(eye.at.xyz, q.xyz, eye.at.w, q.w); let c = exp(-r.cloud);
  rays[i] = r.light.a; rays[i + 1u] = r.light.b; rays[i + 2u] = vec4f(r.light.c, r.left.a.xy * c); rays[i + 3u] = vec4f(r.left.a.zw, r.left.b.xy) * c; rays[i + 4u] = vec4f(r.left.b.zw, r.left.c) * c; rays[i + 5u] = vec4f(r.ground, f32(r.steps), r.cloud, 0.0);
}
