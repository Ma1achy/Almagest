// #import ../../shaders/srgb.wgsl
// #import ../../views/debug/reading.wgsl
@group(1) @binding(0) var<storage, read> matter_table: array<vec4u>;

struct Incident { sun: vec3f, angularRadiusRad: f32, direct: vec3f, shadow: f32, sky: vec3f, exposure: f32 }
struct SurfaceSample {
  recipe: MaterialRow, matter: Matter, skin: Skin, shape: vec3f, eye: vec3f, cause: Cause,
  placement: f32, footprintM: f32, reliefSlope2: f32, glow: vec3f, direct: vec3f, shine: vec3f,
  scattered: vec3f, incident: Incident, moreGrey: vec3f,
}

var<private> worldAcrossM: vec3f;
var<private> worldDownM: vec3f;
fn orientPixel(basis: mat3x3f) { pixelAcrossM = inBasis(basis, worldAcrossM); pixelDownM = inBasis(basis, worldDownM); }
fn inBasis(basis: mat3x3f, direction: vec3f) -> vec3f { return vec3f(dot(direction, basis[0]), dot(direction, basis[1]), dot(direction, basis[2])); }
fn lightMatter(recipe: MaterialRow, matter: Matter, skin: Skin, shape: vec3f, eye: vec3f, footprintM: f32, cause: Cause, placement: f32, light: Incident, lost: f32) -> SurfaceSample {
  return SurfaceSample(recipe, matter, skin, shape, eye, cause, placement, footprintM, lost, matter_warm(skin, matter.kelvin) + matter_lamp(matter),
    vec3f(0.0), vec3f(0.0), matter_sky(skin, light.sky, eye), light, vec3f(0.0));
}
fn sunOn(previous: SurfaceSample, sun: vec3f, width: f32, flux: vec3f, channel: u32) -> SurfaceSample {
  var s = previous;
  reflectedSun = vec3f(0.0);
  let response = matter_sun(s.skin, sun, width, s.eye);
  s.direct += flux * response;
  s.shine += flux * reflectedSun * (1.0 - s.skin.loose);
  // #place grey
  return s;
}
