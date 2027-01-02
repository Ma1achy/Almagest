struct GroundSkin {
  recipe: MaterialRow,
  matter: Matter,
  optics: Skin,
  cause: Cause,
  index: u32,
  lost: f32,
  local: GroundFrame,
  contact: Contact,
}
struct GroundCover {
  rows: array<u32, 9>,
  weights: array<f32, 9>,
  deposits: Deposits,
}

// source: artist choice, coarse at the upper wash limit and fine at the lower, with a smooth return outside the surf zone
fn shoreGrade(shoreM: vec4f, heightM: f32) -> f32 {
  let rangeM = shoreM.y + shoreM.z + shoreM.w;
  if (rangeM <= 0.0) { return 0.0; }
  let centreM = shoreM.x - 0.5 * shoreM.y;
  let level = (heightM - centreM) / rangeM;
  return (2.0 * smoothstep(-0.5, 0.5, level) - 1.0) * (1.0 - smoothstep(0.5, 1.0, abs(level)));
}

// source: area-weighted optical responses of parallel patches, with unresolved slopes added in variance
fn coveredSkin(a: Skin, b: Skin, part: f32) -> Skin {
  if (part <= 0.0) { return a; }
  if (part >= 1.0) { return b; }
  return Skin(normalize(mix(a.n, b.n, part)), mix_rough(a.rough, b.rough, part),
    mix(a.sent, b.sent, part), mix(a.front, b.front, part), mix(a.mirror, b.mirror, part), mix(a.open, b.open, part),
    mix(a.warm, b.warm, part), mix(a.clear, b.clear, part), mix(a.through, b.through, part),
    mix(a.told, b.told, part), mix(a.told_front, b.told_front, part),
    mix(a.coat, b.coat, part), mix_rough(a.coat_rough, b.coat_rough, part),
    normalize(mix(a.coat_n, b.coat_n, part)), mix(a.wrap, b.wrap, part),
    mix(a.subsurface, b.subsurface, part), mix(a.glint, b.glint, part),
    normalize(mix(a.glint_n, b.glint_n, part)), mix_rough(a.glint_rough, b.glint_rough, part), mix(a.eon, b.eon, part), mix(a.loose, b.loose, part));
}

fn looseShare(cover: GroundCover) -> f32 {
  var loose = 0.0;
  var total = 0.0;
  for (var i = 0u; i < 9u; i++) {
    let share = cover.weights[i];
    if (share <= 0.0 || cover.rows[i] == NO_ROW) { continue; }
    loose += share * loose_of(cover.rows[i]);
    total += share;
  }
  return loose / max(total, 1e-6);
}

fn frameSkin(cover: GroundCover, local: GroundFrame, shape: vec3f, fp: f32, cause: Cause) -> GroundSkin {
  var result: GroundSkin;
  var total = 0.0;
  // #place fine-pixel-begin
  orientPixel(local.basis);
  // #place fine-pixel-end
  let n = inBasis(local.basis, shape);
  for (var i = 0u; i < 9u; i++) {
    let share = cover.weights[i];
    let row = cover.rows[i];
    if (share <= 0.0 || row == NO_ROW) { continue; }
    var recipe = unpack_material(row);
    recipe.seed += local.seed;
    var here = cause;
    if (cause.own < 0.0) { here = Cause(1.0 - share, share, cause.up, cause.age); }
    let bed = cover.deposits.bed;
    let climate = cover.deposits.climate;
    let snow = recipe.sub.x == FRESH_SNOW || recipe.sub.x == AGED_SNOW;
    if (snow && climate.y > 0.0) {
      // source: optical mixture of the exposed surface and the fraction covered by fresh snow
      here.age *= 1.0 - climate.z;
    }
    if (!snow && bed.w > 0.0) {
      here.age = mix(here.age, bed.x / bed.w, bed.w);
    // #place bed
    }
    // #place transport
    recipe.answers.w *= select(1.0, surfaceWeather.x, climate.y > 0.0 && (recipe.flags & 1u) == 1u);
// #place optics-begin
    reliefSlope2 = 0.0;
    var young: Matter;
    // #place fine-begin
    if (largestFeatureM(recipe) > fp) { young = mat_young(recipe, local.atM, n, fp, here); } else
    // #place fine-end
    { young = mat_unresolved(recipe, local.atM, n, fp); }
    let aged = mat_aged(recipe, young, local.atM, fp, here);
    var one = surfaceMaterial(recipe, local.atM, n, fp, aged);
    one.n = local.basis * one.n;
    surfaceOptics.coatN = local.basis * surfaceOptics.coatN;
    // #place fine-turned-begin
    surfaceOptics.glintN = local.basis * surfaceOptics.glintN;
    surfaceOptics.macroN = local.basis * surfaceOptics.macroN;
    // #place fine-turned-end
// #place optics-end
    let next = contactOf(recipe);
    total += share;
    let part = contactShare(result.contact, next, share / total, local.atM, fp);
    if (part <= 0.0) { continue; }
// #place response-begin
    var optics = matter_skin(one);
    optics.loose = recipe.loose;
    result.optics = coveredSkin(result.optics, optics, part);
    result.matter = matter_over(result.matter, one, part);
    result.lost = mix(result.lost, reliefSlope2, part);
// #place response-end
    if (part >= 0.5) {
      result.index = i;
      result.cause = here;
      result.recipe = recipe;
      result.local = local;
      result.contact = next;
    }
  }
  return result;
}

fn groundSkin(cover: GroundCover, area: GroundSupport, altitudeM: f32, shape: vec3f, fp: f32, cause: Cause) -> GroundSkin {
  var result: GroundSkin;
  var total = 0.0;
  for (var k = 0u; k < 8u; k++) {
    let corner = supportCorner(k);
    let weight = supportWeight(area, corner);
    if (weight <= 0.0) { continue; }
    let local = supportFrame(area, corner, altitudeM);
    let one = frameSkin(cover, local, shape, fp, cause);
    total += weight;
    let part = frameShare(one.contact, weight / total, fp);
// #place mix-begin
    let optics = coveredSkin(result.optics, one.optics, part);
    let matter = matter_over(result.matter, one.matter, part);
    let lost = mix(result.lost, one.lost, part);
// #place mix-end
    if (part >= 0.5) { result = one; }
// #place finish-begin
    result.matter = matter;
    result.optics = optics;
    result.lost = lost;
// #place finish-end
  }
// #place tone-begin
  result.optics.sent = min(result.optics.sent * soilTone, vec3f(0.98));
// #place tone-end
  // #place fine-seen-begin
  orientPixel(result.local.basis);
  // #place fine-seen-end
  heightM = result.contact.heightM;
  return result;
}
