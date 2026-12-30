@group(0) @binding(11) var groundShape: texture_2d<u32>;
@group(0) @binding(12) var groundIdentity: texture_2d<u32>;
@group(0) @binding(13) var groundSkyOut: texture_storage_2d<rg32uint, write>;
struct SkySlice { rowStart: u32, rows: u32 }
@group(0) @binding(14) var<uniform> skySlice: SkySlice;

var<private> placeLevel: u32;
fn acrossM(texels: vec2f) -> vec2f {
  let du = pagePlace.du;
  let dv = pagePlace.dv;
  return vec2f(texels.x * dv.y - texels.y * du.y, texels.y * du.x - texels.x * dv.x) / (du.x * dv.y - du.y * dv.x);
}
fn facetAltitudeM(page: u32, uv: vec2f) -> f32 {
  let at = max(uv, vec2f(0.0)) * (f32(SOIL_SIDE) / RELIEF_CELLS);
  let square = min(vec2u(at), vec2u(u32(SOIL_SIDE) - 1u));
  let within = at - vec2f(square);
  let triangle = 2u * (square.y * u32(SOIL_SIDE) + square.x) + u32(within.x + within.y > 1.0);
  let nodes = facetNodes(page, triangle);
  let middle = (nodeUV(nodes.x) + nodeUV(nodes.y) + nodeUV(nodes.z)) * (RELIEF_CELLS / 3.0);
  let normal = inBasis(pagePlace.basis, pages[page].facets[triangle].normal);
  let wide = exp2(f32(placeLevel) - f32(pages[page].tile.y));
  return pages[page].facets[triangle].altitudeM - wide * dot(acrossM(uv - middle), normal.xy) / max(normal.z, 0.05);
}
// the ground of a page at a texel, over its own heights or, before they are there, over its facets
fn pageAltitudeM(page: u32, uv: vec2f) -> f32 {
  let relief = pages[page].relief;
  if (relief != 0u) { return pages[page].shell.z + pageHeightM(relief - 1u, uv); }
  return facetAltitudeM(page, uv);
}

// source: Bavoil and Sainz 2008, the sky a slope sees by the highest ground in eight directions, sines squared for a matte surface;
// Losasso and Hoppe 2004, twice as far is read from a page twice as wide
const SKY_STEPS = 14u;
const SKY_WIDER = 24.0;
// source: OURS, suns whose light is followed back from the ground around, one byte each
const RETURN_SUNS = 4u;
struct SkySeen { open: f32, returned: vec4f }

fn slopeAt(page: u32, uv: vec2f, wide: f32) -> vec3f {
  let at = clamp(uv, vec2f(0.0), vec2f(RELIEF_CELLS - 1.0));
  let hereM = pageAltitudeM(page, at);
  let alongM = pageAltitudeM(page, at + vec2f(1.0, 0.0)) - hereM;
  let downM = pageAltitudeM(page, at + vec2f(0.0, 1.0)) - hereM;
  return normalize(vec3f(-(alongM * pagePlace.du + downM * pagePlace.dv) / wide, 1.0));
}

// source: four doubling steps, the horizon of Bavoil and Sainz 2008 toward one sun alone
fn sunReaches(page: u32, uv: vec2f, wide: f32, sun: vec3f) -> f32 {
  let along = vec2f(dot(pagePlace.du, sun.xy), dot(pagePlace.dv, sun.xy)) / wide;
  let perM = length(along);
  if (perM < 1e-20) { return 1.0; }
  let baseM = pageAltitudeM(page, uv);
  for (var texels = 2.0; texels < 32.0; texels *= 2.0) {
    var there = page;
    var at = uv + along * (texels / perM);
    if (any(at < vec2f(0.0)) || any(at > vec2f(RELIEF_CELLS))) {
      let beside = besidePage(page, at, vec2f(0.0));
      if (beside.page == NO_ROW) { break; }
      there = beside.page;
      at = clamp(beside.uv, vec2f(0.0), vec2f(RELIEF_CELLS));
    }
    if (pageAltitudeM(there, at) - baseM > sun.z * texels / perM) { return 0.0; }
  }
  return 1.0;
}

fn openSky(start: u32, normal: vec3f, suns: array<vec3f, RETURN_SUNS>, lamps: u32) -> SkySeen {
  var returned = vec4f(0.0);
  let baseM = pageAltitudeM(start, pagePlace.uv);
  let radiusM = pages[start].shell.w;
  var hidden = 0.0;
  for (var way = 0u; way < 8u; way++) {
    let angle = f32(way) * 0.78539816;
    let step = vec2f(cos(angle), sin(angle));
    let ground = acrossM(step);
    var page = start;
    var uv = pagePlace.uv;
    var wide = 1.0;
    var highest = 0.0;
    var seen = PageBeside(NO_ROW, uv, 1.0);
    var reach = 1.5;
    for (var k = 0u; k < SKY_STEPS; k++) {
      var at = uv + step * reach;
      var there = page;
      var span = wide;
      if (any(at < vec2f(0.0)) || any(at > vec2f(RELIEF_CELLS))) {
        let beside = besidePage(page, at, vec2f(0.0));
        if (beside.page == NO_ROW) { break; }
        there = beside.page;
        span = wide / beside.wider;
        at = clamp(beside.uv, vec2f(0.0), vec2f(RELIEF_CELLS));
      }
      let across = ground * (reach * wide);
      let rise = pageAltitudeM(there, at) - baseM - dot(across, across) / (2.0 * radiusM);
      let height = dot(normalize(vec3f(across, rise)), normal);
      if (height > highest) {
        highest = height;
        seen = PageBeside(there, at, span);
      }
      reach *= 1.8;
      if (reach > SKY_WIDER) {
        let above = pages[page].edges >> 8u;
        if (above == 0u) { break; }
        uv = uvAbove(page, uv);
        page = above - 1u;
        wide *= 2.0;
        reach *= 0.5;
      }
    }
    let share = highest * highest / 8.0;
    hidden += share;
    if (seen.page == NO_ROW || lamps == 0u) { continue; }
    let slope = slopeAt(seen.page, seen.uv, seen.wider);
    for (var star = 0u; star < lamps; star++) {
      let sun = suns[star];
      let faces = dot(slope, sun);
      if (faces > 0.0) { returned[star] += share * faces * sunReaches(seen.page, seen.uv, seen.wider, sun); }
    }
  }
  return SkySeen(1.0 - hidden, returned);
}

const SKY_KNOWN = 0x800000u;
@compute @workgroup_size(8, 8) fn groundSky(@builtin(global_invocation_id) id: vec3u) {
  let pixel = id.xy + vec2u(0u, skySlice.rowStart);
  let size = textureDimensions(groundIdentity);
  if (any(pixel >= size) || id.y >= skySlice.rows) { return; }
  let identity = textureLoad(groundIdentity, pixel, 0);
  var known = vec2u(0u);
  if (identity.x != 0u) {
    let page = identity.x - 1u;
    if (pages[page].shell.w > 0.0) {
      let shape = bitcast<vec4f>(textureLoad(groundShape, pixel, 0));
      let triangle = identity.y & 0x7fffffffu;
      let face = pages[page].facets[triangle];
      let v = views[pages[page].frame];
      let first = pages[page].first + 3u * triangle;
      let eyeM = (apartToEye(first) + apartToEye(first + 1u) + apartToEye(first + 2u)) / 3.0;
      let across = (vec2f(pixel) + 0.5 - 0.5 * vec2f(size)) / v.focalPx;
      let offsetM = eyeM + shape.w * normalize(across.x * v.right + across.y * v.down - v.back);
      let nodes = facetNodes(page, triangle);
      let slopes = uvPerM(first, nodes);
      let centreM = vec3f(face.cell) * GROUND_CELL + face.restM;
      let up = normalize(centreM + offsetM);
      let level = offsetM - up * (dot(offsetM, face.normal) / dot(up, face.normal));
      placeLevel = pages[page].tile.y;
      pagePlace.met = true;
      pagePlace.basis = pageBasis(up);
      let normal = inBasis(pagePlace.basis, face.normal);
      pagePlace.du = acrossGround(slopes[0], normal);
      pagePlace.dv = acrossGround(slopes[1], normal);
      let middle = (nodeUV(nodes.x) + nodeUV(nodes.y) + nodeUV(nodes.z)) / 3.0;
      pagePlace.uv = clamp(middle + vec2f(dot(slopes[0], level), dot(slopes[1], level)), vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
      let body = atmosphere(pages[page].body);
      var suns: array<vec3f, RETURN_SUNS>;
      for (var star = 0u; star < min(body.stars, 23u); star++) {
        let disc = bitcast<vec4f>(sunlight[starStart(body, star)]);
        let sun = normalize(disc.xyz - centreM - offsetM);
        var reaches = f32(dot(sun, shape.xyz) > 0.0);
        if (reaches > 0.0 && pages[page].relief != 0u) { reaches = pageShadow(sun, page); }
        else if (reaches > 0.0) { reaches = sunReaches(page, pagePlace.uv, 1.0, inBasis(pagePlace.basis, sun)); }
        if (reaches == 0.0) { known.x |= 1u << star; }
        if (star < RETURN_SUNS) { suns[star] = inBasis(pagePlace.basis, sun); }
      }
      let sky = openSky(page, inBasis(pagePlace.basis, shape.xyz), suns, min(body.stars, RETURN_SUNS));
      known.x |= SKY_KNOWN | (u32(round(255.0 * clamp(sky.open, 0.0, 1.0))) << 24u);
      known.y = pack4x8unorm(sky.returned);
    }
  }
  textureStore(groundSkyOut, pixel, vec4u(known, 0u, 0u));
}

fn apartToEye(vertex: u32) -> vec3f {
  let p = vertices[vertex];
  let v = views[p.frame];
  return ((v.origin - p.high) + (v.residual - p.low) + v.shift * v.back) * v.metres;
}
