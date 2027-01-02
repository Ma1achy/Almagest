var<private> pixelAcrossM: vec3f;
var<private> pixelDownM: vec3f;
var<private> heightOnly: bool;

// source: projection of the two pixel differentials onto a material gradient
fn pixelSpanM(direction: vec3f, fp: f32) -> f32 {
  if (dot(pixelAcrossM, pixelAcrossM) + dot(pixelDownM, pixelDownM) == 0.0) { return fp * length(direction); }
  return length(vec2f(dot(pixelAcrossM, direction), dot(pixelDownM, direction)));
}

// source: variance of the mean of independent cells falls as inverse area
fn grainVisible(sizeM: f32, fp: f32) -> f32 {
  return shows(4.0 * sizeM, fp) * sizeM / length(vec2f(sizeM, fp));
}

struct RepeatLayer {
  spacingM: f32, changeM: f32, regularity: f32, sizeSpread: f32,
  shapeSpread: f32, angleSpreadRad: f32, colourSpread: f32, pattern: f32,
}
fn repeatLayer(r: MaterialRow, index: u32) -> RepeatLayer {
  var layer: RepeatLayer;
  if (r.layers > 0u) {
    let words = matter_table[r.layers + index];
    let size = unpack2x16float(words.x);
    let spread = unpack2x16float(words.y);
    let shape = unpack2x16float(words.z);
    let colour = unpack2x16float(words.w);
    layer = RepeatLayer(size.x, size.y, spread.x, spread.y, shape.x, shape.y, colour.x, colour.y);
  }
  return layer;
}

fn layerSignal(layer: RepeatLayer, p: vec3f, fp: f32, seed: u32) -> f32 {
  let visible = shows(layer.changeM, fp);
  if (visible <= 0.0) { return 0.0; }
  let broad = wave3(p / layer.changeM, seed);
  let pitchM = layer.spacingM * exp2(layer.sizeSpread * broad.w);
  let fine = shows(pitchM, fp);
  if (fine <= 0.0) { return broad.w * visible * (1.0 - layer.regularity); }
  let at = p / layer.spacingM + (1.0 - layer.regularity) * layer.shapeSpread * broad.xyz;
  var detail = wave3(at, seed + 1u).w;
  if (layer.pattern > 0.0) {
    let turn = (1.0 - layer.regularity) * layer.angleSpreadRad * broad.w;
    let phase = 6.2831853 * dot(at.xy, vec2f(cos(turn), sin(turn)));
    let aligned = select(cos(phase) * cos(6.2831853 * at.y), cos(phase), layer.pattern > 1.0);
    detail = mix(detail, aligned, layer.regularity);
  }
  return mix(broad.w * visible * (1.0 - layer.regularity), detail, fine);
}

fn piecePosition(layer: RepeatLayer, p: vec3f, fp: f32, seed: u32) -> vec3f {
  if (layer.changeM <= fp || layer.regularity >= 1.0) { return p; }
  let shift = wave3(p / layer.changeM, seed);
  var bend = vec4f(0);
  if (layer.spacingM > fp && layer.shapeSpread > 0.0) { bend = wave3(p / layer.spacingM, seed + 1u); }
  // source: a displacement of amplitude wavelength / (2 pi) gives unit peak strain for a sinusoid
  let strain = layer.changeM * layer.sizeSpread * shift.xyz * shows(layer.changeM, fp);
  let edge = layer.spacingM * layer.shapeSpread * bend.xyz * shows(layer.spacingM, fp);
  return p + (strain + edge) * ((1.0 - layer.regularity) / 6.2831853);
}

fn arranged(r: MaterialRow, p: vec3f, fp: f32) -> MaterialRow {
  if (r.layers == 0u) { return r; }
  var row = r;
  if (!heightOnly) {
    let colour = repeatLayer(r, 1u);
    if (colour.colourSpread > 0.0 && r.share.x * r.share.y > 0.0) {
      let transfer = min(r.share.x, r.share.y) * colour.colourSpread * layerSignal(colour, p, fp, r.seed + 42u);
      row.share += vec4f(transfer, -transfer, 0.0, 0.0);
    }
  }
  let relief = repeatLayer(r, 2u);
  if (relief.changeM > fp && r.relief > 0.0) {
    row.relief *= 1.0 + relief.sizeSpread * layerSignal(relief, p, fp, r.seed + 44u);
  }
  return row;
}

fn wornCause(r: MaterialRow, cause: Cause, p: vec3f, fp: f32) -> Cause {
  if (r.layers == 0u || cause.age <= 0.0 || cause.age >= 1.0) { return cause; }
  let wear = repeatLayer(r, 4u);
  if (wear.changeM <= fp) { return cause; }
  var here = cause;
  let rate = layerSignal(wear, p, fp, r.seed + 48u);
  here.age += min(cause.age, 1.0 - cause.age) * wear.sizeSpread * rate;
  return here;
}

struct Fabric {
  cleavage: f32, grainM: f32, poreM: f32, voidShare: f32,
  shellM: f32, bandM: f32, rind: u32, filmGrainM: f32,
}

fn rockFabric(r: MaterialRow) -> Fabric {
  let words = matter_table[r.layers + LAYER_COUNT - 2u];
  let split = unpack2x16float(words.x);
  let holes = unpack2x16float(words.y);
  let deposits = unpack2x16float(words.z);
  return Fabric(split.x, split.y, holes.x, holes.y, deposits.x, deposits.y, wide_row(words.w & 65535u), unpack2x16float(words.w).y);
}

// source: two neighbouring sieve classes. Coarse grains sit proud of the smaller grains that pack the spaces between.
fn grainSlope(at: Flat, sizeM: f32, slope: f32, fp: f32, seed: u32, grade: f32) -> vec4f {
  let seen = grainVisible(sizeM, fp);
  if (seen <= 0.0 || slope <= 0.0) { return vec4f(0); }
  let grain = cells2(at.q / sizeM, seed);
  let coarse = mr(grain.id, 1) < 0.5 * (1.0 + grade);
  var sample = grain;
  if (!coarse && sizeM > 2.0 * fp) { sample = cells2(at.q * (2.0 / sizeM), seed + 1u); }
  let offset = sample.to.xy;
  let pitchM = select(0.5 * sizeM, sizeM, coarse);
  let strength = grainVisible(pitchM, fp) * slope * pitchM / length(vec2f(pitchM, fp));
  heightM -= 0.5 * pitchM * strength * dot(offset, offset);
  let id = sample.id;
  return vec4f(strength * (at.u * offset.x + at.v * offset.y), mr(id, 0));
}

fn grainWeather(r: MaterialRow, p: vec3f, fp: f32, weather: Cause) -> Cause {
  if (heightOnly) { return weather; }
  return wornCause(r, weather, p, fp);
}

fn coatWeather(r: MaterialRow, p: vec3f, fp: f32, weather: Cause) -> Cause {
  if (r.form >= 2u) { return weather; }
  return wornCause(r, weather, p, fp);
}
