// #import ../look.wgsl
struct Hits { size: vec2u, slot: u32, pad: u32, wm2: vec4f }
@group(0) @binding(0) var<uniform> hits: Hits;
@group(0) @binding(1) var<storage, read_write> star_hits: array<vec4f>;

@compute @workgroup_size(8, 8)
fn holeHits(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= hits.size)) { return; }
  let seen = hole_look(id.xy);
  let at = 4u * (id.y * hits.size.x + id.x);
  let shows = hole.ready > 0.5 && (seen.through < 0.999 || any(seen.light > vec3f(0.0)));
  star_hits[at] = vec4f(select(0.0, max(seen.dist, 1.0), shows), 0.0, 0.0, bitcast<f32>(select(0u, hits.slot, seen.through < 0.5)));
  star_hits[at + 1u] = vec4f(seen.light * hits.wm2.rgb, 0.0);
  star_hits[at + 2u] = vec4f(0.0);
  // source: OURS, as compose.wgsl of the stars: gas that takes most of the light behind it is solid for the picture, which gives such a hit its own light in its own pixel at once
  star_hits[at + 3u] = vec4f(vec3f(select(1.0, select(0.0, seen.through, seen.through >= 0.5), shows)), 0.0);
}
