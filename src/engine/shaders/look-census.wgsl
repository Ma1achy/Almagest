// #import ./look-rows.wgsl
struct Slice { first: u32, count: u32, spare: vec2u }
struct Census { shown: atomic<u32>, inside: atomic<u32>, bins: array<atomic<u32>, 112> }
@group(0) @binding(5) var<storage, read_write> census: Census;
@group(1) @binding(0) var<uniform> slice: Slice;

const PER_TEN = 4.0;
@compute @workgroup_size(64) fn countMarks(@builtin(global_invocation_id) id: vec3u) {
  if id.x >= slice.count { return; }
  let m = marks[slice.first + id.x];
  if m.point.frame == ON_SCREEN { return; }
  let clipped = markPosition(m);
  if clipped.w < nearM || any(abs(clipped.xy) > vec2f(clipped.w)) { return; }
  let ray = vec3f(clipped.x * 0.5 * limits.size.x, -clipped.y * 0.5 * limits.size.y, 0) / (clipped.w * limits.focalPx) + vec3f(0, 0, 1);
  let away = clipped.w * length(ray);
  atomicAdd(&census.inside, 1u);
  atomicAdd(&census.bins[u32(clamp(log2(max(away, 1.0)) / log2(10.0) * PER_TEN, 0.0, 111.0))], 1u);
  if within(ray, clipped.w) { atomicAdd(&census.shown, 1u); }
}
