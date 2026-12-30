// #import ../../debug-picture/pass.wgsl
// #import ./sample.wgsl
// #import ./ground-light.wgsl
struct SurfaceTriangle {
  pointM: vec3f, row: u32,
  shape: vec3f, placement: f32,
  cause: Cause,
  incident: Incident,
}
@group(0) @binding(4) var<storage, read> triangles: array<SurfaceTriangle>;
struct Passage { transmission: vec3f, first: u32, scattered: vec3f, end: u32 }
@group(0) @binding(6) var<storage, read> paths: array<Passage>;
@group(0) @binding(7) var<storage, read> surrounding: array<vec2u>;
struct Reading { size: vec2f, pointer: vec2f, channel: vec4f }
@group(0) @binding(5) var<uniform> reading: Reading;

struct SurfaceVertex {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) triangle: u32,
  @location(1) offsetM: vec3f,
  @location(2) toEyeM: vec3f,
  @location(3) @interpolate(flat) page: u32,
  @location(4) low: vec4f,
  @location(5) high: vec4f,
  @location(6) fields: vec4f,
  @location(7) bed: vec4f,
  @location(8) climate: vec4f,
  @location(9) flow: vec4f,
  @location(10) shoreM: vec4f,
}
fn cornerOffset(triangle: u32) -> u32 { return surrounding[triangle * SURROUNDING + 11u].x; }

fn apartM(a: Point, b: Point) -> vec3f { return difference(a.high, a.low, b.high, b.low) * views[a.frame].metres; }

@vertex fn surfaceVertex(@builtin(vertex_index) i: u32, @builtin(instance_index) base: u32) -> SurfaceVertex {
  var result: SurfaceVertex;
  result.page = NO_ROW;
  var vertex = i;
  result.triangle = (i - base) / 3u;
  if (base >= 0x80000000u) {
    let page = base - 0x80000000u;
    if (i >= pages[page].count) { result.pos = vec4f(0,0,-1,1); return result; }
    vertex += pages[page].first;
    result.page = page;
    result.triangle = facingFacet(page, i / 3u);
    let node = soilNode(page, result.triangle, i % 3u);
    result.low = node.low;
    result.high = node.high;
    result.fields = node.fields;
    let deposits = pages[page].deposits[nodeIndex(page, result.triangle, i % 3u)];
    result.bed = deposits.bed;
    result.climate = deposits.climate;
    result.flow = deposits.flow;
    result.shoreM = deposits.shoreM;
  } else if (base >= 0x40000000u) {
    let index = base - 0x40000000u;
    let v = views[sunlight[index * 5u + 4u].z];
    let ndc = 4.0 * corner(i) - 1.0;
    let pixel = ndc / (pixels() * v.focalPx);
    result.pos = vec4f(ndc, 0, 1);
    result.triangle = index;
    result.page = 0x40000000u;
    result.toEyeM = (v.origin + v.residual + v.back * v.shift) * v.metres;
    result.offsetM = pixel.x * v.right + pixel.y * v.down - v.back;
    return result;
  }
  if (result.page == NO_ROW) {
    let start = cornerOffset(result.triangle);
    if (start > 0u) {
      let node = start + 4u * (1u + (i - base) % 3u);
      result.low = environment(node);
      result.high = environment(node + 2u);
      let extra = start + 16u + 10u * ((i - base) % 3u);
      result.fields = environment(extra);
      result.bed = environment(extra + 2u);
      result.climate = environment(extra + 4u);
      result.flow = environment(extra + 6u);
      result.shoreM = environment(extra + 8u);
    }
  }
  let p = vertices[vertex];
  let first = vertex - vertex % 3u;
  let v = views[p.frame];
  let offsetM = (apartM(p, vertices[first]) + apartM(p, vertices[first + 1u]) + apartM(p, vertices[first + 2u])) / 3.0;
  let toEyeM = ((v.origin - p.high) + (v.residual - p.low) + v.shift * v.back) * v.metres;
  result.pos = clip(p);
  result.offsetM = offsetM;
  result.toEyeM = toEyeM;
  return result;
}

// source: first diffuse reflection in the rendering equation, with projected solid angles divided by pi.
fn groundReturn(index: u32) -> vec3f {
  let face = triangles[index];
  let light = face.incident;
  let skin = matter_skin(matter_of(unpack_material(face.row), face.shape));
  var irradiance = light.sky + light.direct * ((1.0 - light.shadow) * max(0.0, dot(face.shape, light.sun)));
  let path = paths[index];
  for (var i = path.first; i < path.end; i++) {
    let beam = paths[i];
    irradiance += beam.scattered * ((1.0 - bitcast<f32>(beam.end)) * max(0.0, dot(face.shape, beam.transmission)));
  }
  return irradiance * skin.sent;
}

fn anotherSun(previous: SurfaceSample, sun: vec3f, width: f32, flux: vec3f, channel: u32) -> SurfaceSample {
  var s = previous;
  reflectedSun = vec3f(0.0);
  let response = matter_sun(s.skin, sun, width, s.eye);
  s.direct += flux * response;
  s.shine += flux * reflectedSun;
  if (channel == GREY_LIGHT) { s.moreGrey += rec709_luma(flux) * response; }
  if (channel == GREY_MATERIAL) { s.moreGrey += flux * matter_sun(greyCard(s.shape), sun, width, s.eye); }
  return s;
}
fn environment(at: u32) -> vec4f {
  return bitcast<vec4f>(vec4u(surrounding[at], surrounding[at + 1u]));
}
fn sampleVertex(p: SurfaceVertex, channel: u32, footprintM: f32) -> SurfaceSample {
  if (p.page != NO_ROW) { return sampleGround(p, footprintM, channel); }
  let face = triangles[p.triangle];
  var light = face.incident;
  var openSky = 1.0;
  var bounced = vec3f(0.0);
  let first = p.triangle * SURROUNDING;
  let above = environment(first + 3u);
  let ground = environment(first + 5u);
  let behind = environment(first + 7u);
  let water = environment(first + 9u);
  surfaceWeather = vec2f(ground.w, behind.w);
  let range = surrounding[first];
  for (var i = range.x; i < range.y; i++) {
    let item = surrounding[i];
    let share = bitcast<f32>(item.y);
    openSky -= share;
    bounced += share * groundReturn(item.x);
  }
  light.sky = max(openSky, 0.0) * light.sky + bounced;
  let last = surrounding[first + 2u];
  var s: SurfaceSample;
  var basis = mat3x3f(vec3f(1,0,0), vec3f(0,1,0), vec3f(0,0,1));
  var atM = face.pointM + p.offsetM;
  if (last.y == NO_ROW) {
    s = surfaceSample(face.row, face.pointM + p.offsetM, face.shape, normalize(p.toEyeM), footprintM, face.cause, face.placement, light);
  } else {
    let cell = bitcast<vec3i>(vec3u(surrounding[first + 1u], last.x));
    let up = normalize(vec3f(cell) * GROUND_CELL + face.pointM);
    let altitudeM = bitcast<f32>(last.y) + dot(up, p.offsetM);
    let area = groundSupport(cell, face.pointM + p.offsetM);
    var cover: GroundCover;
    let start = cornerOffset(p.triangle);
    var cause = face.cause;
    if (start > 0u) {
      var rows: array<u32, 9>;
      for (var i = 0u; i < 8u; i++) { rows[i] = surrounding[start + i / 2u][i % 2u]; }
      rows[8] = surrounding[first + 11u].y;
      cover = pageCover(rows, p);
      cause.own = -1.0;
    } else {
      cover.rows[0] = face.row;
      cover.weights[0] = 1.0;
    }
    let skin = groundSkin(cover, area, altitudeM, face.shape, footprintM, cause);
    basis = skin.local.basis;
    atM = skin.local.atM;
    s = lightMatter(skin.recipe, skin.matter, skin.optics, face.shape, normalize(p.toEyeM), footprintM, skin.cause, select(face.placement, f32(skin.index), start > 0u), light, skin.lost);
  }
  let visibility = recipeSun(s.recipe, atM, inBasis(basis, face.shape), footprintM, s.cause, inBasis(basis, light.sun), light.angularRadiusRad);
  s.direct *= visibility;
  s.shine *= visibility;
  s.incident.shadow = 1.0 - visibility * (1.0 - light.shadow);
  let up = select(face.shape.xyz, above.xyz, above.w > 0.0);
  var irradiance = light.sky + light.direct * (1.0 - s.incident.shadow) * clamp(dot(up, light.sun), 0.0, 1.0);
  let path = paths[p.triangle];
  throughAir = path.transmission;
  fromAir = path.scattered;
  for (var i = path.first; i < path.end; i++) {
    let beam = paths[i];
    let sun = beam.transmission;
    let width = bitcast<f32>(beam.first);
    let clear = recipeSun(s.recipe, atM, inBasis(basis, face.shape), footprintM, face.cause, inBasis(basis, sun), width);
    let flux = beam.scattered * (clear * (1.0 - bitcast<f32>(beam.end)));
    irradiance += flux * clamp(dot(up, sun), 0.0, 1.0);
    s = anotherSun(s, sun, width, flux, channel);
  }
  transmission = rec709_luma(matter_sky_behind(s.skin, vec3f(3.14159265), s.eye));
  if (above.w > 0.0 || water.w > 0.0) {
    let view = mirrorView(s.skin, face.shape, s.eye);
    let reflected = mix(ground.xyz, light.sky / 3.14159265, skyShare(view, up));
    let back = select(behind.xyz, water.xyz * irradiance / 3.14159265, water.w > 0.0);
    let ambient = hemisphereAmbient(s.skin.n, up, light.sky, ground.xyz);
    s.scattered = matterSurroundings(s.skin, s.eye, ambient, reflected, back);
    transmission = 0.0;
  }
  s.skin.open *= max(openSky, 0.0);
  return s;
}
fn surfacePixelSizeM(acrossM: vec3f, downM: vec3f) -> f32 {
  worldAcrossM = acrossM;
  worldDownM = downM;
  pixelAcrossM = worldAcrossM;
  pixelDownM = worldDownM;
  return max(length(worldAcrossM), length(worldDownM));
}
@fragment fn surfacePixel(p: SurfaceVertex) -> @location(0) vec4f {
  let fp = surfacePixelSizeM(dpdx(p.offsetM), dpdy(p.offsetM));
  if (p.page == 0x40000000u) { return skyColour(atmosphere(p.triangle), p.toEyeM, normalize(p.offsetM)); }
  let sample = sampleVertex(p, NO_ROW, fp);
  let light = throughAir * (sample.direct + sample.scattered + sample.glow) + fromAir;
  return vec4f(exposed(sample, light), 1.0 - transmission);
}
@fragment fn readSurface(p: SurfaceVertex) -> @location(0) vec4f {
  let channel = u32(reading.channel.x);
  let fp = surfacePixelSizeM(dpdx(p.offsetM), dpdy(p.offsetM));
  return materialReading(sampleVertex(p, channel, fp), channel);
}
