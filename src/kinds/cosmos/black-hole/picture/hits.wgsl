// #import ../look.wgsl
struct Hits { size: vec2u, slot: u32, round: u32, wm2: vec4f }
@group(0) @binding(0) var<uniform> hits: Hits;
@group(0) @binding(1) var<storage, read_write> star_hits: array<vec4f>;

@compute @workgroup_size(8, 8)
fn holeHits(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= hits.size)) { return; }
  let seen = hole_look(id.xy);
  let at = 4u * (id.y * hits.size.x + id.x);
  let shows = hole.ready > 0.5 && (seen.through < 0.999 || any(seen.light > vec3f(0.0)));
  var light = select(vec3f(0.0), seen.light * hits.wm2.rgb, shows);
  var through = select(1.0, seen.through, shows);
  var dist = select(0.0, max(seen.dist, 1.0), shows);
  if (hits.round > 0u) {
    let share = 1.0 / f32(hits.round + 1u);
    let held = star_hits[at].x;
    light = mix(star_hits[at + 1u].rgb, light, share);
    through = mix(star_hits[at + 3u].w, through, share);
    if (dist == 0.0 || (held > 0.0 && held < dist)) { dist = held; }
  }
  // source: OURS, as compose.wgsl of the stars: gas that takes most of the light behind it is solid for the picture, which gives such a hit its own light in its own pixel at once
  let solid = through < 0.5;
  star_hits[at] = vec4f(dist, 0.0, 0.0, bitcast<f32>(select(0u, hits.slot, solid)));
  star_hits[at + 1u] = vec4f(light, 0.0);
  star_hits[at + 2u] = vec4f(0.0);
  star_hits[at + 3u] = vec4f(vec3f(select(through, 0.0, solid)), through);
}
