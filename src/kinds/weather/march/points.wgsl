// Follows field.wgsl, for the check against the core: what stands at points. In: place and the size being resolved; out: drops, ice, rain, texel; then the clear way and three heights.
@group(0) @binding(4) var<storage, read_write> asked: array<vec4f>;
@compute @workgroup_size(16) fn points(@builtin(global_invocation_id) g: vec3u) {
  let i = 2u * g.x; if (i >= arrayLength(&asked)) { return; }
  let q = asked[i]; let a = cloud_at(q.xyz, q.w); let z = height_of(q.xyz);
  asked[i] = vec4f(a.drops, a.ice, rain_at(q.xyz, q.w, a), a.tx); asked[i + 1u] = vec4f(clear_way(q.xyz, z, 0.3), a.c[1], a.c[4], a.c[7]);
}
