fn groundGap(posM: vec3f, fp: f32) -> vec4f {
  let plane = rock_field_outline(posM);
  var gapM = plane;
  var stepM = abs(plane);
// #place cliff-begin
  if (field.cliff) {
    let rock = rock_solid_field_eval(posM, fp, pages[field.page].rock);
    gapM = rock[0];
    stepM = min(abs(gapM), rock[1]);
  }
// #place cliff-end
// #place grain-begin
  if (field.grain) {
    heightOnly = true;
    let young = mat_young(field.recipe, posM, field.normal, fp, field.cause);
    let layer = mat_aged(field.recipe, young, posM, fp, field.cause);
    heightOnly = false;
    gapM -= heightM;
    stepM = abs(gapM);
  }
// #place grain-end
// #place stones-begin
  if (field.sizesM.x > 0.0) {
    let up = field.normal.z;
    let stone = rock_boulders_eval(posM, posM.z - plane / up, -field.normal.xy / up, fp,
      field.sizesM, field.covers, pages[field.page].wear, pages[field.page].roughM / field.sizesM.x, field.seed);
    return vec4f(min(gapM, stone.x), stepM, select(0.0, stone.w, stone.x < gapM), stone.y);
  }
// #place stones-end
  return vec4f(gapM, stepM, 0.0, 0.0);
}

fn solidNormal(posM: vec3f, fp: f32) -> vec3f {
  // source: tetrahedral gradient of the same signed distance over the pixel footprint
  let e = vec2f(0.5, -0.5) * fp;
  let g = e.xyy * groundGap(posM + e.xyy, fp).x + e.yyx * groundGap(posM + e.yyx, fp).x
    + e.yxy * groundGap(posM + e.yxy, fp).x + e.xxx * groundGap(posM + e.xxx, fp).x;
  if (dot(g, g) == 0.0) { return field.normal; }
  return normalize(g);
}
