struct Soils { low: vec4f, high: vec4f }
// source: relief.ts packCoverShares, fifteen parts shared by eight soils
fn texelSoils(row: u32, at: vec2u, share: f32) -> Soils {
  let word = reliefPages[row].soils[at.y * RELIEF_STORE + at.x];
  let low = (vec4u(word) >> vec4u(0u, 4u, 8u, 12u)) & vec4u(15u);
  let high = (vec4u(word) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u);
  return Soils(vec4f(low) * (share / 15.0), vec4f(high) * (share / 15.0));
}
fn pageSoils(p: SurfaceVertex) -> Soils {
  if (p.page == NO_ROW || pages[p.page].relief == 0u || pages[p.page].soils == 0u) { return Soils(p.low, p.high); }
  let uv = clamp(p.pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS + 1.0;
  let cell = vec2u(uv);
  let f = uv - vec2f(cell);
  let row = pages[p.page].relief - 1u;
  let share = pages[p.page].detailShare;
  let a = texelSoils(row, cell, share * (1.0 - f.x) * (1.0 - f.y));
  let b = texelSoils(row, cell + vec2u(1u, 0u), share * f.x * (1.0 - f.y));
  let c = texelSoils(row, cell + vec2u(0u, 1u), share * (1.0 - f.x) * f.y);
  let d = texelSoils(row, cell + vec2u(1u, 1u), share * f.x * f.y);
  return Soils(p.low * (1.0 - share) + a.low + b.low + c.low + d.low, p.high * (1.0 - share) + a.high + b.high + c.high + d.high);
}
