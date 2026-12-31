struct Soils { low: vec4f, high: vec4f }
// source: relief.ts packCoverShares, fifteen parts shared by eight soils
fn texelSoils(row: u32, at: vec2u, share: f32) -> Soils {
  let word = reliefPages[row].soils[at.y * RELIEF_STORE + at.x];
  let low = (vec4u(word) >> vec4u(0u, 4u, 8u, 12u)) & vec4u(15u);
  let high = (vec4u(word) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u);
  return Soils(vec4f(low) * (share / 15.0), vec4f(high) * (share / 15.0));
}
// source: Strugar 2010 (CDLOD), how far a place has gone from the page above to its own, by its own distance alone, so that pages of two levels agree where they meet
fn reliefAbove(page: u32) -> u32 { return pages[max(pages[page].edges >> 8u, 1u) - 1u].relief * min(pages[page].edges >> 8u, 1u); }
fn ownShare(page: u32, distanceM: f32) -> f32 {
  let texelPx = reliefPages[pages[page].relief - 1u].bounds.w * views[pages[page].frame].focalPx / max(distanceM, 1e-3);
  return mix(1.0, clamp((2.0 * texelPx / TEXEL_PX - 1.0) / (WHOLE_AT - 1.0), 0.0, 1.0), f32(min(reliefAbove(page), 1u)));
}
fn uvAbove(page: u32, uv: vec2f) -> vec2f { return 0.5 * (uv + vec2f(pages[page].tile.zw & vec2u(1u)) * RELIEF_CELLS); }
fn soilsOver(row: u32, uv: vec2f, share: f32) -> Soils {
  let cell = vec2u(uv + 1.0);
  let f = uv + 1.0 - vec2f(cell);
  let a = texelSoils(row, cell, share * (1.0 - f.x) * (1.0 - f.y));
  let b = texelSoils(row, cell + vec2u(1u, 0u), share * f.x * (1.0 - f.y));
  let c = texelSoils(row, cell + vec2u(0u, 1u), share * (1.0 - f.x) * f.y);
  let d = texelSoils(row, cell + vec2u(1u, 1u), share * f.x * f.y);
  return Soils(a.low + b.low + c.low + d.low, a.high + b.high + c.high + d.high);
}
fn pageSoils(p: SurfaceVertex) -> Soils {
  if (p.page == NO_ROW || pages[p.page].relief == 0u || (pages[p.page].soils & 255u) == 0u) { return Soils(p.low, p.high); }
  let uv = clamp(p.pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  let share = pages[p.page].detailShare;
  let own = ownShare(p.page, length(p.toEyeM));
  let here = soilsOver(pages[p.page].relief - 1u, uv, share * own);
  let above = soilsOver(max(reliefAbove(p.page), 1u) - 1u, uvAbove(p.page, uv), share * (1.0 - own));
  return Soils(p.low * (1.0 - share) + here.low + above.low, p.high * (1.0 - share) + here.high + above.high);
}
// source: relief.ts packPaint, the root of the light a texel sends back, and its roughness, which is never nothing where a page is painted
fn paintOver(row: u32, uv: vec2f) -> vec4f {
  let cell = vec2u(uv + 1.0);
  let f = uv + 1.0 - vec2f(cell);
  let i = cell.y * RELIEF_STORE + cell.x;
  let near = mix(unpack4x8unorm(reliefPages[row].soils[i]), unpack4x8unorm(reliefPages[row].soils[i + 1u]), f.x);
  let next = mix(unpack4x8unorm(reliefPages[row].soils[i + RELIEF_STORE]), unpack4x8unorm(reliefPages[row].soils[i + RELIEF_STORE + 1u]), f.x);
  return mix(near, next, f.y);
}
fn pagePainted(page: u32) -> bool { return pages[page].relief != 0u && reliefPages[max(pages[page].relief, 1u) - 1u].painted > 0.0; }
fn readPaint(p: SurfaceVertex) {
  if (!pagePainted(p.page)) { return; }
  let uv = clamp(p.pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  let above = paintOver(max(reliefAbove(p.page), 1u) - 1u, uvAbove(p.page, uv));
  let root = mix(above, paintOver(pages[p.page].relief - 1u, uv), ownShare(p.page, length(p.toEyeM)));
  paintHere = vec4f(root.xyz * root.xyz, root.w);
}

// source: relief.ts heatCode, even steps of 1 / T between which the light of a texel and the next is interpolated
fn texelHeat(row: u32, cell: vec2u) -> f32 {
  let i = cell.y * RELIEF_STORE + cell.x;
  return f32((reliefPages[row].heat[i / 4u] >> (8u * (i % 4u))) & 255u);
}
fn heatOver(row: u32, uv: vec2f) -> f32 {
  let cell = vec2u(uv + 1.0);
  let f = uv + 1.0 - vec2f(cell);
  return mix(mix(texelHeat(row, cell), texelHeat(row, cell + vec2u(1u, 0u)), f.x),
    mix(texelHeat(row, cell + vec2u(0u, 1u)), texelHeat(row, cell + vec2u(1u, 1u)), f.x), f.y);
}
fn pageKelvin(page: u32, pageUV: vec2f, distanceM: f32) -> f32 {
  let uv = clamp(pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  let own = ownShare(page, distanceM);
  var code = heatOver(pages[page].relief - 1u, uv);
  if (own < 1.0) { code = mix(heatOver(reliefAbove(page) - 1u, uvAbove(page, uv)), code, own); }
  if (code <= 1.0) { return 0.0; }
  return 1.0 / mix(HEAT_LOW, HEAT_HIGH, (code - 1.0) / 254.0);
}
