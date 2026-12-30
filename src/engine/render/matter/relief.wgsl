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
  if (recipe.family == 0u && (recipe.layers == 0u || recipe.own[0] <= cellM || cause.age <= 0.0)) { return 1.0; }
  let hereM = heightM;
  let variance = brushVariance;
  let bundles = bundleSlope;
  let rank = grainRank;
  let gap = grainGap;
  let piece = grainId;
  let sizeM = grainSizeM;
  let sorting = rippleSorting;
  let wasHeightOnly = heightOnly;
  heightOnly = true;
  // source: sample the horizon at logarithmic intervals out to one radius or the shadow of a standing piece, whichever is shorter
  var endM = cellM;
  if (recipe.family == LOOSE_BED && recipe.layers > 0u) {
    let pieceEndM = min(0.5 * recipe.piece.x, recipe.piece.y * run / elevation);
    let rippleEndM = select(0.0, min(0.5 * recipe.own[4], recipe.own[5] * run / elevation), recipe.own[4] > 0.0 && recipe.own[5] > 0.0);
    endM = max(cellM, max(pieceEndM, rippleEndM));
  }
  let steps = select(0u, 3u, endM > cellM);
  var visible = 1.0;
  var previousM = 0.0;
  for (var i = 0u; i <= steps; i++) {
    let distanceM = cellM * pow(endM / cellM, f32(i) / f32(max(1u, steps)));
    let there = pointM + along * (distanceM / run);
    // source: midpoint quadrature over the sampled half interval towards the previous horizon point.
    let spanM = max(cellM, 0.5 * (distanceM - previousM));
    let base = mat_young(recipe, there, shape, spanM, cause);
    if (recipe.film != NO_ROW && recipe.film_um * 1e-6 > 0.02 * spanM) {
      let _aged = mat_aged(recipe, base, there, spanM, cause);
    }
    previousM = distanceM;
    // source: horizon clearance and projected penumbra of the solar disc
    let clearanceM = distanceM * elevation / run - (heightM - hereM);
    let halfM = (0.5 * cellM * elevation + distanceM * radiusRad / run) / run;
    visible = min(visible, smoothstep(-halfM, halfM, clearanceM));
    if (visible <= 0.0) { break; }
  }
  heightOnly = wasHeightOnly;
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
