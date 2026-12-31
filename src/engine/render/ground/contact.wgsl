fn groundContact(body: Atmosphere, pointM: vec3f, p: SurfaceVertex, face: Facet, local: GroundFrame, recipe: MaterialRow, cause: Cause, fp: f32) -> GroundContact {
  field = GroundField();
  var flat: GroundContact;
  flat.normal = face.normal;
  flat.found = pagePlace.met;
  flat.steps = pageSteps;
  if (fp <= 0.0 || face.spanM <= fp) { return flat; }
  let page = p.page;
  groundBasis = local.basis;
  groundDirection = inBasis(groundBasis, -normalize(p.toEyeM));
  field.page = page;
  field.baseM = local.atM;
  field.normal = inBasis(groundBasis, face.normal);
  if (field.normal.z <= 0.0 || dot(groundDirection, field.normal) >= 0.0) { return flat; }
  let slope = length(field.normal.xy) / field.normal.z;
  if (pagePlace.met) {
    field.relief = pages[page].relief;
    let bounds = reliefPages[field.relief - 1u].bounds;
    field.share = pages[page].detailShare;
    field.du = inBasis(groundBasis, pagePlace.basis * vec3f(pagePlace.du, 0.0)).xy;
    field.dv = inBasis(groundBasis, pagePlace.basis * vec3f(pagePlace.dv, 0.0)).xy;
    field.uv = pagePlace.uv;
    field.plane = vec3f(pagePlace.steep, pageHeightM(field.relief - 1u, field.uv));
    field.steep = 2.0 * bounds.z * field.share * bounds.w * length(vec2f(length(field.du), length(field.dv)));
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
  if (field.reachM == 0.0) { return flat; }
  var result = traceGround(body, pointM, fp, length(p.toEyeM));
  flat.blocked = result.blocked;
  if (!result.found) { return flat; }
  result.steps += pageSteps;
  result.normal = groundBasis * result.normal;
  return result;
}
