// source: OURS, ground some thirty pixels wide tells the mean of the land in sight and not the stripe that a pixel lies on; its width goes by the way to the eye alone, so that pages of two levels give one colour where they meet
const AROUND_PX = 32.0;
fn landSent(at: u32, uv: vec2f, own: vec3f) -> vec3f {
  // #place sent
}
fn aroundSent(page: u32, pageUV: vec2f, awayM: f32, own: vec3f) -> vec3f {
  if (page == NO_ROW || pages[page].relief == 0u) { return own; }
  var at = page;
  var uv = clamp(pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  var level = max(0.0, log2(AROUND_PX * awayM / (views[pages[page].frame].focalPx * texelWideM(page))));
  for (; level >= 1.0 && reliefAbove(at) != 0u; level -= 1.0) {
    uv = uvAbove(at, uv);
    at = (pages[at].edges >> 8u) - 1u;
  }
  let here = landSent(at, uv, own);
  if (reliefAbove(at) == 0u) { return here; }
  return mix(here, landSent((pages[at].edges >> 8u) - 1u, uvAbove(at, uv), own), min(level, 1.0));
}
