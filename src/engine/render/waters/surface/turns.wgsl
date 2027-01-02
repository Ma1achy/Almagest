// #import ./search.wgsl
// source: OURS, how often a later pass is sent out and what its rays have asked for; a ray asks before it goes on, so that no pass gives out more than its share, and one that has to wait calls the next pass and is counted
@group(0) @binding(12) var<storage, read_write> turns: array<atomic<u32>>;
fn water_claims(looks: u32) -> bool {
  return find.claims > 0u && atomicAdd(&turns[find.claims], looks) + looks <= LOOKS_PER_PASS;
}
fn water_calls() {
  atomicMax(&turns[find.calls + 2u], 1u);
  atomicAdd(&turns[find.calls + 3u], 1u);
}
