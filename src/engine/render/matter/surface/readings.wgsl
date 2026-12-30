fn lightReading(s: SurfaceSample, light: vec3f) -> vec4f { return vec4f(exposed(s, light), rec709_luma(light)); }
fn colourReading(rgb: vec3f) -> vec4f { return vec4f(linear_to_srgb(rgb), rec709_luma(rgb)); }
fn layerReading(row: u32) -> vec4f {
  if row == NO_ROW { return numberReading(-1.0); }
  let part = substance_row(row);
  return colourReading(part.sent + part.mirror);
}
fn greyCard(shape: vec3f) -> Skin {
  // source: photographic 18 percent grey card, ideal matte reflector
  var grey: Skin; grey.n = shape; grey.sent = vec3f(0.18); grey.clear = 1.0; grey.rough = 1.0; grey.open = 1.0;
  return grey;
}
fn materialReading(s: SurfaceSample, channel: u32) -> vec4f {
  let r = s.recipe; let m = s.matter; let skin = s.skin; let light = s.incident;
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
    case SHAPE_NORMAL: { return directionReading(s.shape, s.eye); }
    case RELIEF_NORMAL: { return directionReading(skin.n, s.eye); }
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
      return lightReading(s, s.moreGrey + grey * (1.0 - light.shadow) * matter_sun(skin, light.sun, light.angularRadiusRad, s.eye) + matter_sky(skin, vec3f(rec709_luma(light.sky)), s.eye) + s.glow);
    }
    case GREY_MATERIAL: {
      let grey = greyCard(s.shape);
      return lightReading(s, s.moreGrey + light.direct * (1.0 - light.shadow) * matter_sun(grey, light.sun, light.angularRadiusRad, s.eye) + matter_sky(grey, light.sky, s.eye));
    }
    default: { return numberReading(-1.0); }
  }
}
