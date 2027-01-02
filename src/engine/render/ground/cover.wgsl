struct Soils { low: vec4f, high: vec4f }
// source: relief.ts packCoverShares, fifteen parts shared by eight soils
fn texelSoils(row: u32, at: vec2u, share: f32) -> Soils {
  let word = reliefPages[row].soils[at.y * RELIEF_STORE + at.x];
  let parts = mat2x4f(vec4f((vec4u(word) >> vec4u(0u, 4u, 8u, 12u)) & vec4u(15u)), vec4f((vec4u(word) >> vec4u(16u, 20u, 24u, 28u)) & vec4u(15u))) * (share / 15.0);
  return Soils(parts[0], parts[1]);
}
// source: Strugar 2010 (CDLOD), how far a place has gone from the page above to its own, by its own distance alone, so that pages of two levels agree where they meet
fn reliefAbove(page: u32) -> u32 { return pages[max(pages[page].edges >> 8u, 1u) - 1u].relief * min(pages[page].edges >> 8u, 1u); }
fn ownShare(page: u32, distanceM: f32) -> f32 {
  let texelPx = reliefPages[pages[page].relief - 1u].bounds.w * views[pages[page].frame].focalPx / max(distanceM, 1e-3);
  return mix(1.0, clamp((2.0 * texelPx / TEXEL_PX - 1.0) / (WHOLE_AT - 1.0), 0.0, 1.0), f32(min(reliefAbove(page), 1u)));
}
// source: cube.ts texelM, a quarter of the way round over the texels of a face; halves exactly from level to level
fn texelWideM(page: u32) -> f32 { return pages[page].shell.w * 1.5707963 / (RELIEF_CELLS * exp2(f32(pages[page].tile.y))); }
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
fn pagePainted(page: u32) -> bool { return pages[page].relief != 0u && reliefPages[max(pages[page].relief, 1u) - 1u].painted > 0.0; }

// source: relief.ts, a byte for each texel of a page, the heat of its melt in one plane and its tone in the other
fn texelByte(row: u32, plane: u32, cell: vec2u) -> f32 {
  let i = cell.y * RELIEF_STORE + cell.x;
  return f32((reliefPages[row].bytes[plane * RELIEF_HEAT + i / 4u] >> (8u * (i % 4u))) & 255u);
}
fn byteOver(row: u32, plane: u32, uv: vec2f) -> f32 {
  let cell = vec2u(uv + 1.0);
  let f = uv + 1.0 - vec2f(cell);
  return mix(mix(texelByte(row, plane, cell), texelByte(row, plane, cell + vec2u(1u, 0u)), f.x), mix(texelByte(row, plane, cell + vec2u(0u, 1u)), texelByte(row, plane, cell + vec2u(1u, 1u)), f.x), f.y);
}
fn pageByte(page: u32, plane: u32, pageUV: vec2f, distanceM: f32) -> f32 {
  let uv = clamp(pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  let own = ownShare(page, distanceM);
  let here = byteOver(pages[page].relief - 1u, plane, uv);
  if (own >= 1.0) { return here; }
  return mix(byteOver(reliefAbove(page) - 1u, plane, uvAbove(page, uv)), here, own);
}
// source: relief.ts heatCode, even steps of 1 / T between which the light of a texel and the next is interpolated
fn pageKelvin(page: u32, pageUV: vec2f, distanceM: f32) -> f32 {
  let code = pageByte(page, 0u, pageUV, distanceM);
  return select(1.0 / mix(HEAT_LOW, HEAT_HIGH, (code - 1.0) / 254.0), 0.0, code <= 1.0);
}
// source: relief.ts toneCode, what fifteen parts of a soil round away and what its maker paints brighter or darker
fn pageTone(p: SurfaceVertex) -> f32 {
  if (p.page == NO_ROW || pages[p.page].relief == 0u || (pages[p.page].soils & 0x20000000u) == 0u) { return 1.0; }
  soilLights = vec2u(sunlight[7u * pages[p.page].body + 5u].w, sunlight[7u * pages[p.page].body + 6u].w);
  return exp2(mix(TONE_LOW, TONE_HIGH, (pageByte(p.page, 1u, p.pageUV, length(p.toEyeM)) - 1.0) / 254.0) * pages[p.page].detailShare);
}
