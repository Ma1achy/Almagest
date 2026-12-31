// source: relief.ts packPaint, the root of the light a texel sends back, and its roughness, which is never nothing where a page is painted
fn paintOver(row: u32, uv: vec2f) -> vec4f {
  let cell = vec2u(uv + 1.0);
  let f = uv + 1.0 - vec2f(cell);
  let i = cell.y * RELIEF_STORE + cell.x;
  let near = mix(unpack4x8unorm(reliefPages[row].soils[i]), unpack4x8unorm(reliefPages[row].soils[i + 1u]), f.x);
  let next = mix(unpack4x8unorm(reliefPages[row].soils[i + RELIEF_STORE]), unpack4x8unorm(reliefPages[row].soils[i + RELIEF_STORE + 1u]), f.x);
  return mix(near, next, f.y);
}
// source: relief.ts setPaint, a place whose maker names a colour, a roughness and lost slopes at each texel
fn lawSkin(cover: GroundCover, face: Facet, restM: vec3f, up: vec3f, altitudeM: f32, eye: vec3f, texelM: f32, fp: f32) -> GroundSkin {
  let p = pixelOnPage;
  let uv = clamp(p.pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  let above = paintOver(max(reliefAbove(p.page), 1u) - 1u, uvAbove(p.page, uv));
  let root = mix(above, paintOver(pages[p.page].relief - 1u, uv), ownShare(p.page, length(p.toEyeM)));
  var most = 0u;
  for (var i = 1u; i < 9u; i++) { if (cover.weights[i] > cover.weights[most]) { most = i; } }
  var skin: GroundSkin;
  skin.index = most;
  skin.recipe = unpack_material(cover.rows[most]);
  skin.matter = matter_of(skin.recipe, face.normal);
  skin.optics = matter_skin(skin.matter);
  skin.optics.n = face.normal;
  skin.optics.coat_n = face.normal;
  skin.optics.glint_n = face.normal;
  skin.optics.glint = 0.0;
  skin.optics.mirror = vec3f(0.0);
  skin.optics.clear = 1.0;
  skin.optics.sent = lawChannels(root.xyz * root.xyz);
  skin.optics.warm = vec3f(1.0) - skin.optics.sent;
  // source: a mineral of index 1.5 sends back 0.04 at its front; cloud/land-kinds render.ts gloss, ground as rough as 0.95 has none
  skin.optics.front = 0.04 * clamp((0.96 - root.w) / 0.02, 0.0, 1.0);
  skin.optics.rough = clamp(lose(root.w, pageSlope2), LEAST_ROUGH, 1.0);
  skin.optics.open = 1.0;
  // source: cloud/land-kinds render.ts, ground is plain matte under a gloss of its own roughness
  skin.optics.eon = 0.0;
  skin.optics = filmOver(skin.optics, up, p.fields.x);
  skin.lost = pageSlope2;
  return skin;
}
