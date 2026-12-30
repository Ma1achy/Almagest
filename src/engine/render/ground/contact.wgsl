fn groundContact(p: SurfaceVertex, face: Facet, local: GroundFrame, recipe: MaterialRow, cause: Cause, fp: f32) -> GroundContact {
  field = GroundField();
  var flat: GroundContact;
  flat.normal = face.normal;
  if (fp <= 0.0 || face.spanM <= fp) { return flat; }
  let page = p.page;
  groundBasis = local.basis;
  groundDirection = inBasis(groundBasis, -normalize(p.toEyeM));
  field.page = page;
  field.baseM = local.atM;
  field.normal = inBasis(groundBasis, face.normal);
  if (field.normal.z <= 0.0 || dot(groundDirection, field.normal) >= 0.0) { return flat; }
  let slope = length(field.normal.xy) / field.normal.z;
  field.relief = pages[page].relief;
  if (field.relief != 0u) {
    let bounds = reliefPages[field.relief - 1u].bounds;
    field.share = pages[page].detailShare * shows(face.spanM, fp);
    field.bounds = bounds * field.share;
    let dx = inBasis(groundBasis, worldAcrossM).xy;
    let dy = inBasis(groundBasis, worldDownM).xy;
    let det = dx.x * dy.y - dx.y * dy.x;
    if (det == 0.0) { return flat; }
    let across = vec2f(dy.y, -dy.x) * (RELIEF_CELLS / det);
    let down = vec2f(-dx.y, dx.x) * (RELIEF_CELLS / det);
    field.du = across * acrossPage.x + down * downPage.x;
    field.dv = across * acrossPage.y + down * downPage.y;
    field.uv = p.pageUV * RELIEF_CELLS;
    field.plane = pagePlane(page, p.triangle);
    field.bounds.z = bounds.z * field.share * bounds.w * length(vec2f(length(field.du), length(field.dv)));
  }
  let reachM = pages[page].reachM;
  field.cliff = slope > pages[page].reposeTan && reachM > fp;
  // #place role
  if (field.cliff) {
    field.reachM = reachM;
  } else {
    field.grain = recipe.relief > fp;
    if (field.grain) {
      field.recipe = recipe;
      field.cause = cause;
      field.reachM = recipe.relief;
    }
// #place stones-begin
    let sizes = pages[page].sizesM;
    if (sizes.x >= 3.0 * fp && p.fields.z > 0.0 && p.fields.w == 0.0) {
      field.sizesM = sizes;
      field.seed = u32(pages[page].rock[0]);
      let cover = min(p.fields.z, pages[page].cover);
      let largest = rock_golombek_cover(sizes.x, cover);
      let middle = rock_golombek_cover(sizes.y, cover);
      field.covers = vec3f(largest, middle - largest, cover - middle);
      // source: rock_boulders_eval tests centres within 1.3 diameters above the ground
      field.reachM = max(field.reachM, 1.3 * sizes.x);
    }
// #place stones-end
  }
  if (field.reachM == 0.0 && field.bounds.x == field.bounds.y) { return flat; }
  var result = traceGround(groundDirection, fp, length(p.toEyeM));
  if (!result.found) { result.normal = face.normal; return result; }
  result.normal = groundBasis * result.normal;
  return result;
}
