// source: original shingle radii between 0.30 and 0.48 cell widths
const CLAST_RADIUS = 0.39;
// source: original shingle specimen, mean projected area of an isolated piece per cell
const ISOLATED_AREA = 0.456;
// source: litter.wgsl, the leaves and twigs of final--wood-1600.png
const BLADE_SHARE = 0.82;
const TWIG_HALF_WIDTH = 0.075;
const TWIG_HALF_LENGTH = 0.48;
fn clastDensity(density: f32, below: bool) -> f32 {
  // source: Golombek et al. (2021) R2 / ground-history/ground.ts multi-decade clast cascade filling pores from cobbles down to coarse grit
  return select(density, density * (0.72 + 0.28 * density), below);
}
fn clastFootprint(many: f32, packed: bool) -> f32 {
  // source: bed.test.ts upper course and fragment probe, 39.4% at 97% density and 20.7% uncovered after three classes at 96%.
  // source: pairwise occlusion scales with density squared.
  return select(ISOLATED_AREA, mix(ISOLATED_AREA, 0.41, many), packed);
}
// what a bed is made of, whatever the width of a pixel: whether leaves lie on it, whether its pieces are packed, how many courses it has and the grain that ends them
struct Courses { fallen: bool, packed: bool, count: u32, sedimentM: f32 }
fn coursesOf(r: MaterialRow) -> Courses {
  let fallen = r.own[7] > 0.0 && r.own[8] > 0.0 && r.piece.y > 0.0;
  let packed = r.form != 5u && !fallen && repeatLayer(r, 0u).spacingM > 0.0 && r.piece.z > 0.0;
  // source: the supporting sizes start one grade finer, down to the smallest pieces that fill pores.
  return Courses(fallen, packed, select(3u, 5u, packed), select(0.0, rockFabric(r).grainM, packed));
}
// the share of cells with a piece and the area they cover, in the mean, of one course whose pieces are s wide
fn courseArea(r: MaterialRow, bed: Courses, density: f32, level: u32, s: f32) -> vec2f {
  // source: projected diameter is twice the mean radius. A pixel spanning several clasts retains their area-averaged variance.
  let diskM = 2.0 * CLAST_RADIUS * s;
  var many = clastDensity(density, level >= 3u);
  if (bed.sedimentM > 0.0) { many *= smoothstep(bed.sedimentM, 2.0 * bed.sedimentM, diskM); }
  // source: integral of the parabolic blade and rectangular twig over the unit cell, weighted by frequency; area between the two parabolic margins integrated over the length
  let twig = 4.0 * TWIG_HALF_LENGTH * TWIG_HALF_WIDTH;
  let litterArea = r.own[7] * select(2.0 / 3.0, mix(twig, 2.0 / 3.0, BLADE_SHARE), r.layers > 0u);
  return vec2f(many, many * select(clastFootprint(many, bed.packed), litterArea, bed.fallen));
}
// the light of the sky between pieces: what one lets in, and what it hides from those below
fn courseSky(r: MaterialRow, bed: Courses, many: f32) -> vec2f {
  let spaced = repeatLayer(r, 0u).spacingM > 0.0 && !bed.fallen;
  // source: OURS, the mean over a round piece of what mat_grains draws on it, and over the ground about it of the shade at its foot
  return vec2f(select(0.83, 0.887, spaced), 1.0 - select(0.2, 0.088, spaced) * many);
}
// source: the mean over a disc of the smoothstep from 0.82 of its radius to its rim
const BURIED_RIM = 0.1703;
// the share of a piece that the ground about it covers, in the mean
fn buriedShare(sunk: bool, level: u32) -> f32 { return select(0.0, BURIED_RIM * select(0.28, 0.48, level >= 1u), sunk); }
// source: mat_grains with every piece inside the pixel, the share of ground left bare and the sky seen in the mean
fn coursesFar(r: MaterialRow) -> vec2f {
  let bed = coursesOf(r);
  let density = clamp(r.own[2], 0.0, 1.0);
  var left = 1.0;
  var held = 0.0;
  var under = 1.0;
  var open = 0.0;
  var s = max(r.piece.x, 1e-4);
  for (var level = 0u; level < bed.count && 2.0 * CLAST_RADIUS * s > bed.sedimentM; level++) {
    let course = courseArea(r, bed, density, level, s);
    let sky = courseSky(r, bed, course.x);
    open += course.y * sky.x * under;
    held += left * course.y * buriedShare(bed.packed && r.form != 4u, level);
    left *= 1.0 - course.y;
    under *= (1.0 - course.y) * sky.y;
    s *= clamp(r.own[0], 0.05, 0.9);
  }
  return vec2f(left + held, open + under);
}
