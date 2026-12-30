// #import ../../shaders/srgb.wgsl
// #import ../../views/debug/reading.wgsl
@group(1) @binding(0) var<storage, read> matter_table: array<vec4u>;

struct Incident {
  sun: vec3f, angularRadiusRad: f32,
  direct: vec3f, shadow: f32,
  sky: vec3f, exposure: f32,
}
struct SurfaceSample {
  recipe: MaterialRow,
  matter: Matter,
  skin: Skin,
  shape: vec3f,
  eye: vec3f,
  cause: Cause,
  placement: f32,
  footprintM: f32,
  reliefSlope2: f32,
  glow: vec3f,
  direct: vec3f,
  shine: vec3f,
  scattered: vec3f,
  incident: Incident,
  moreGrey: vec3f,
}

var<private> worldAcrossM: vec3f;
var<private> worldDownM: vec3f;
fn orientPixel(basis: mat3x3f) {
  pixelAcrossM = inBasis(basis, worldAcrossM);
  pixelDownM = inBasis(basis, worldDownM);
}
fn inBasis(basis: mat3x3f, direction: vec3f) -> vec3f {
  return vec3f(dot(direction, basis[0]), dot(direction, basis[1]), dot(direction, basis[2]));
}
fn surfaceSample(row: u32, pointM: vec3f, shape: vec3f, eye: vec3f, footprintM: f32, cause: Cause, placement: f32, light: Incident) -> SurfaceSample {
  let basis = mat3x3f(vec3f(1,0,0), vec3f(0,1,0), vec3f(0,0,1));
  return surfaceIn(unpack_material(row), pointM, shape, eye, footprintM, cause, placement, light, basis);
}
fn surfaceIn(recipe: MaterialRow, pointM: vec3f, shape: vec3f, eye: vec3f, footprintM: f32, cause: Cause, placement: f32, light: Incident, basis: mat3x3f) -> SurfaceSample {
  reliefSlope2 = 0.0;
  let young = mat_young(recipe, pointM, inBasis(basis, shape), footprintM, cause);
  let lost = reliefSlope2;
  let aged = mat_aged(recipe, young, pointM, footprintM, cause);
  var matter = surfaceMaterial(recipe, pointM, inBasis(basis, shape), footprintM, aged);
  matter.n = basis * matter.n;
  surfaceOptics.coatN = basis * surfaceOptics.coatN;
  surfaceOptics.glintN = basis * surfaceOptics.glintN;
  surfaceOptics.macroN = basis * surfaceOptics.macroN;
  return lightMatter(recipe, matter, matter_skin(matter), shape, eye, footprintM, cause, placement, light, lost);
}

fn lightMatter(recipe: MaterialRow, matter: Matter, skin: Skin, shape: vec3f, eye: vec3f, footprintM: f32, cause: Cause, placement: f32, light: Incident, lost: f32) -> SurfaceSample {
  let glow = matter_warm(skin, matter.kelvin) + matter_lamp(matter);
  let beam = light.direct * (1.0 - light.shadow);
  reflectedSun = vec3f(0.0);
  let direct = beam * matter_sun(skin, light.sun, light.angularRadiusRad, eye);
  let shine = beam * reflectedSun;
  let scattered = matter_sky(skin, light.sky, eye);
  return SurfaceSample(recipe, matter, skin, shape, eye, cause, placement, footprintM, lost, glow, direct, shine, scattered, light, vec3f(0.0));
}

fn exposed(s: SurfaceSample, light: vec3f) -> vec3f {
  return linear_to_srgb(light * s.incident.exposure);
}
fn lightReading(s: SurfaceSample, light: vec3f) -> vec4f { return vec4f(exposed(s, light), rec709_luma(light)); }
fn colourReading(rgb: vec3f) -> vec4f { return vec4f(linear_to_srgb(rgb), rec709_luma(rgb)); }
fn layerReading(row: u32) -> vec4f {
  if row == NO_ROW { return numberReading(-1.0); }
  let part = substance_row(row);
  return colourReading(part.sent + part.mirror);
}
fn greyCard(shape: vec3f) -> Skin {
  // source: photographic 18 percent grey card, ideal matte reflector
  var grey: Skin;
  grey.n = shape;
  grey.sent = vec3f(0.18);
  grey.clear = 1.0;
  grey.rough = 1.0;
  grey.open = 1.0;
  return grey;
}
fn materialReading(s: SurfaceSample, channel: u32) -> vec4f {
  let r = s.recipe;
  let m = s.matter;
  let skin = s.skin;
  let light = s.incident;
  let grainM = select(r.piece.x, r.own[7], r.family == METAL_FAMILY);
  switch channel {
    case BASE_COLOUR: { return colourReading(skin.sent + skin.mirror); }
    case ROUGHNESS: { return numberReading(skin.rough); }
    case METAL: { return numberReading(1.0 - skin.clear); }
    case CLEARNESS: { return colourReading(skin.through); }
    case GLOW: { return lightReading(s, s.glow); }
    case WETNESS: { return numberReading(m.wet); }
    case FILM: { return numberReading(m.film_um); }
    case HEIGHT: { return numberReading(r.relief); }
    case SHAPE_NORMAL, RELIEF_NORMAL: {
      var n = s.shape;
      if channel == RELIEF_NORMAL { n = skin.n; }
      return directionReading(n, s.eye);
    }
    case NORMAL_DIFFERENCE: { return numberReading(turnDegrees(s.shape, skin.n)); }
    case SMALL_SHADOWS: { return numberReading(m.shade); }
    case HOLLOWS: { return numberReading(1.0 - skin.open); }
    case FAMILY: { return numberReading(f32(r.family)); }
    case PATTERN: { return numberReading(f32(r.form)); }
    case CAUSE: { return numberReading(s.placement); }
    case SURFACE_AGE: { return numberReading(s.cause.age); }
    case GRAIN_SIZE: { return numberReading(grainM); }
    case GRAIN_PIXELS: { return numberReading(grainM / s.footprintM); }
    case RELIEF_ROUGHNESS: { return numberReading(s.reliefSlope2); }
    case LAYER_1, LAYER_2, LAYER_3, LAYER_4: { return layerReading(m.sub[channel - LAYER_1]); }
    case FILM_LAYER: { return layerReading(m.film); }
    case SHARE_1, SHARE_2, SHARE_3, SHARE_4: { return numberReading(m.share[channel - SHARE_1]); }
    case DIRECT_LIGHT: { return lightReading(s, s.direct); }
    case SHINE: { return lightReading(s, s.shine); }
    case SCATTERING: { return lightReading(s, s.scattered); }
    case SHADOW: { return numberReading(light.shadow); }
    case GREY_LIGHT: {
      let grey = vec3f(rec709_luma(light.direct));
      let sun = matter_sun(skin, light.sun, light.angularRadiusRad, s.eye);
      return lightReading(s, s.moreGrey + grey * (1.0 - light.shadow) * sun + matter_sky(skin, vec3f(rec709_luma(light.sky)), s.eye) + s.glow);
    }
    case GREY_MATERIAL: {
      let grey = greyCard(s.shape);
      let sun = matter_sun(grey, light.sun, light.angularRadiusRad, s.eye);
      return lightReading(s, s.moreGrey + light.direct * (1.0 - light.shadow) * sun + matter_sky(grey, light.sky, s.eye));
    }
    default: { return numberReading(-1.0); }
  }
}
