var<private> heightM: f32;

fn materialHeightM(row: u32, pointM: vec3f, shape: vec3f, cellM: f32, cause: Cause) -> f32 {
  let matter = mat_at(row, pointM, shape, cellM, cause);
  return heightM;
}

fn reliefSun(row: u32, pointM: vec3f, shape: vec3f, cellM: f32, cause: Cause, sun: vec3f, radiusRad: f32) -> f32 {
  return recipeSun(unpack_material(row), pointM, shape, cellM, cause, sun, radiusRad);
}

fn recipeSun(recipe: MaterialRow, pointM: vec3f, shape: vec3f, cellM: f32, cause: Cause, sun: vec3f, radiusRad: f32) -> f32 {
  let elevation = dot(sun, shape);
  let along = sun - shape * elevation;
  let run = length(along);
  if (run == 0.0 || elevation <= 0.0 || cellM <= 0.0) { return 1.0; }
  let hereM = heightM;
  let variance = brushVariance;
  let bundles = bundleSlope;
  let rank = grainRank;
  let gap = grainGap;
  let piece = grainId;
  let sizeM = grainSizeM;
  let sorting = rippleSorting;
  // source: sample the horizon at logarithmic intervals out to one radius or the shadow of a standing piece, whichever is shorter
  var endM = cellM;
  if (recipe.family == LOOSE_BED && recipe.layers > 0u) {
    endM = max(cellM, min(0.5 * recipe.piece.x, recipe.piece.y * run / elevation));
  }
  let steps = select(0u, 3u, endM > cellM);
  var visible = 1.0;
  for (var i = 0u; i <= steps; i++) {
    let distanceM = cellM * pow(endM / cellM, f32(i) / f32(max(1u, steps)));
    let there = pointM + along * (distanceM / run);
    let next = mat_aged(recipe, mat_young(recipe, there, shape, cellM, cause), there, cellM, cause);
    // source: horizon clearance and projected penumbra of the solar disc
    let clearanceM = distanceM * elevation / run - (heightM - hereM);
    let halfM = (0.5 * cellM * elevation + distanceM * radiusRad / run) / run;
    visible = min(visible, smoothstep(-halfM, halfM, clearanceM));
    if (visible <= 0.0) { break; }
  }
  grainRank = rank;
  grainGap = gap;
  grainId = piece;
  grainSizeM = sizeM;
  rippleSorting = sorting;
  heightM = hereM;
  brushVariance = variance;
  bundleSlope = bundles;
  return visible;
}
