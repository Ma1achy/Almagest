// Follows layers.wgsl, for the check against the old program: what a layer has at points. In: place, size being resolved; layer. Out: drops, ice, how far it is clear.
@group(0) @binding(4) var<storage, read_write> asked: array<vec4f>;
@compute @workgroup_size(16) fn points(@builtin(global_invocation_id) g: vec3u) {
  let i = 2u * g.x; if (i >= arrayLength(&asked)) { return; }
  let q = asked[i]; let a = layer_at(u32(asked[i + 1u].x), q.xyz, q.w); asked[i] = vec4f(a.drops, a.ice, a.way, 0.0);
}
