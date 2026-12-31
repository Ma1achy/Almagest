@group(0) @binding(11) var groundShape: texture_2d<u32>;
@group(0) @binding(12) var groundIdentity: texture_2d<u32>;
@group(0) @binding(13) var groundSkyOut: texture_storage_2d<rgba32uint, write>;
struct SkySlice { rowStart: u32, rows: u32 }
@group(0) @binding(14) var<uniform> skySlice: SkySlice;

var<private> placeLevel: u32;
fn facetAltitudeM(page: u32, uv: vec2f) -> f32 {
  let at = max(uv, vec2f(0.0)) * (f32(SOIL_SIDE) / RELIEF_CELLS);
  let square = min(vec2u(at), vec2u(u32(SOIL_SIDE) - 1u));
  let within = at - vec2f(square);
  let triangle = 2u * (square.y * u32(SOIL_SIDE) + square.x) + u32(within.x + within.y > 1.0);
  let nodes = facetNodes(page, triangle);
  let middle = (nodeUV(nodes.x) + nodeUV(nodes.y) + nodeUV(nodes.z)) * (RELIEF_CELLS / 3.0);
  let facet = pages[page].facets[triangle];
  let centreM = vec3f(facet.cell) * GROUND_CELL + facet.restM;
  // source: a plane seen from the middle of its ball lies as far off along a way as its own distance over the cosine between the two
  if (onGlobe(page)) { return dot(centreM, facet.normal) / max(dot(wayOver(page, uv), facet.normal), 0.05) - pages[page].shell.w; }
  let radiusM = length(centreM);
  let up = centreM / radiusM;
  let rises = dot(facet.normal, up);
  let leans = inBasis(pagePlace.basis, facet.normal - rises * up);
  let awayM = exp2(f32(placeLevel) - f32(pages[page].tile.y)) * acrossM(uv - middle);
  // source: the slope of a facet is that against the ball under its own middle, and a plane rises over its ball by the square of the way over twice the radius
  return facet.altitudeM - dot(awayM, leans.xy) / max(rises, 0.05) + dot(awayM, awayM) / (2.0 * radiusM);
}
fn pageAltitudeM(page: u32, uv: vec2f) -> f32 {
  let relief = pages[page].relief;
  if (relief != 0u) { return pages[page].shell.z + pageHeightM(relief - 1u, uv); }
  return facetAltitudeM(page, uv);
}

// source: Bavoil and Sainz 2008, the sky a slope sees by the highest ground in eight directions, sines squared for a matte surface;
// Losasso and Hoppe 2004, farther ground is read as much wider. How wide goes by the pixel and the way alone, never by the page that happens to stand, so the light is the same on both sides of any edge
const SKY_STEPS = 14u;
const SKY_FIRST = 1.5;
const SKY_NEXT = 1.8;
const SKY_NARROWS = 13.0;
// source: texels.ts, two texels of the widest ground that an eye at rest is given
const SKY_PX = 2.0 * TEXEL_PX;
// source: OURS, suns whose light is followed back from the ground around, one byte each
const RETURN_SUNS = 4u;
// source: OURS, a strip that sends back less than a hundredth of what the shade of a low hill gets
const LEAST_SHARE = 0.0001;
struct SkySeen { open: f32, returned: vec4f }

// land as wide as asked: a page, the one above it, and how far the width lies between the two
struct Land { page: u32, uv: vec2f, above: u32, uvAbove: vec2f, part: f32, scale: f32 }
fn landUp(from_: Land, wideM: f32) -> Land {
  var land = from_;
  let level = max(0.0, log2(wideM / texelWideM(land.page)));
  for (var k = 0u; k < u32(level) && (pages[land.page].edges >> 8u) != 0u; k++) {
    land.uv = uvAbove(land.page, land.uv);
    land.page = (pages[land.page].edges >> 8u) - 1u;
    land.scale *= 0.5;
  }
  let up = pages[land.page].edges >> 8u;
  land.above = max(up, 1u) - 1u;
  land.uvAbove = uvAbove(land.page, land.uv);
  land.part = select(0.0, clamp(log2(wideM / texelWideM(land.page)), 0.0, 1.0), up != 0u);
  return land;
}
fn layerM(page: u32, uv: vec2f) -> f32 {
  let there = besideLevel(page, uv);
  return pageAltitudeM(there.page, clamp(there.uv, vec2f(0.0), vec2f(RELIEF_CELLS)));
}
fn landM(land: Land, awayM: vec2f) -> f32 {
  let texels = land.scale * vec2f(dot(pagePlace.du, awayM), dot(pagePlace.dv, awayM));
  let here = layerM(land.page, land.uv + texels);
  if (land.part <= 0.0) { return here; }
  return mix(here, layerM(land.above, land.uvAbove + 0.5 * texels), land.part);
}

// source: four doubling steps, the horizon of Bavoil and Sainz 2008 toward one sun alone; one place stands for ground as wide as an eighth of the way round, which comes into the light bit by bit
const SUN_COMES = 0.2;
fn sunReaches(land: Land, at: vec2f, hereM: f32, wideM: f32, sun: vec3f) -> f32 {
  let level = length(sun.xy);
  if (level < 1e-6) { return 1.0; }
  var clear = 1.0;
  for (var k = 1.0; k < 16.0; k *= 2.0) {
    let awayM = 2.0 * k * wideM;
    clear = min(clear, 0.5 + (sun.z / level - (landM(land, at + sun.xy * (awayM / level)) - hereM) / awayM) * level / SUN_COMES);
    if (clear <= 0.0) { return 0.0; }
  }
  return clear;
}

fn openSky(start: u32, normal: vec3f, suns: array<vec3f, RETURN_SUNS>, lamps: u32, pixelM: f32) -> SkySeen {
  var returned = vec4f(0.0);
  let leastM = max(SKY_PX * pixelM, texelWideM(start));
  let first = landUp(Land(start, pagePlace.uv, 0u, vec2f(0.0), 0.0, 1.0), leastM);
  let radiusM = pages[start].shell.w + pageAltitudeM(start, pagePlace.uv);
  var hidden = 0.0;
  for (var way = 0u; way < 8u; way++) {
    let angle = f32(way) * 0.78539816;
    let toward = vec2f(cos(angle), sin(angle));
    var land = first;
    let baseM = landM(first, vec2f(0.0));
    var highest = 0.0;
    var awayM = SKY_FIRST * leastM;
    for (var k = 0u; k < SKY_STEPS; k++) {
      let wideM = max(leastM, awayM / SKY_NARROWS);
      land = landUp(land, wideM);
      let at = toward * awayM;
      let thereM = landM(land, at);
      let height = dot(normalize(vec3f(at, thereM - baseM - awayM * awayM / (2.0 * radiusM))), normal);
      if (height > highest) {
        // source: the same integral strip by strip, each new height hides the sky between it and the last and sends back what light falls on it
        let share = (height * height - highest * highest) / 8.0;
        highest = height;
        hidden += share;
        if (share > LEAST_SHARE && lamps > 0u) {
          let slope = normalize(vec3f(landM(land, at - vec2f(wideM, 0.0)) - landM(land, at + vec2f(wideM, 0.0)),
            landM(land, at - vec2f(0.0, wideM)) - landM(land, at + vec2f(0.0, wideM)), 2.0 * wideM));
          for (var star = 0u; star < lamps; star++) {
            let faces = dot(slope, suns[star]);
            if (faces > 0.0) { returned[star] += share * faces * sunReaches(land, at, thereM, wideM, suns[star]); }
          }
        }
      }
      awayM *= SKY_NEXT;
    }
  }
  return SkySeen(1.0 - hidden, returned);
}

// source: four doubling steps along the ground of one page and those beside it, for ground that has no heights of its own to follow
fn facetSun(page: u32, sun: vec3f) -> f32 {
  let land = Land(page, pagePlace.uv, 0u, vec2f(0.0), 0.0, 1.0);
  let startM = landM(land, vec2f(0.0));
  if (!onGlobe(page)) { return step(0.5, sunReaches(land, vec2f(0.0), startM, texelWideM(page), sun)); }
  let level = max(length(sun.xy), 1e-6);
  let elevation = atan2(sun.z, level);
  let radiusM = pages[page].shell.w + startM;
  let toward = pagePlace.basis * vec3f(sun.xy / level, 0.0);
  for (var k = 1.0; k < 16.0; k *= 2.0) {
    let turn = 2.0 * k * texelWideM(page) / radiusM;
    if (elevation + turn > 1.5) { return 1.0; }
    let way = pagePlace.basis[2] * cos(turn) + toward * sin(turn);
    let there = besideLevel(page, uvAround(page, way));
    // source: OURS, over the edge of a face no page is named, and the nearest place of this one lies beside the way and not on it
    if (any(clamp(there.uv, vec2f(0.0), vec2f(RELIEF_CELLS)) != there.uv)) { continue; }
    if (pageAltitudeM(there.page, there.uv) - startM > rayRiseM(radiusM, elevation, turn)) { return 0.0; }
  }
  return 1.0;
}

// source: picture/within-pixel/places.ts lookAside, an eye that looks through another place of the pixel has its right and down leaning on its back by that place over the focal length
fn wayThrough(v: View, atPx: vec2f) -> vec3f {
  let aside = vec2f(dot(v.right, v.back), dot(v.down, v.back));
  let across = atPx / v.focalPx + aside;
  return normalize(across.x * (v.right - aside.x * v.back) + across.y * (v.down - aside.y * v.back) - v.back);
}

// source: OURS, ground some thirty pixels wide tells the mean of the land in sight and not the stripe that a pixel lies on
const AROUND_PX = 32.0;
fn landSoils(page: u32, uv: vec2f, share: f32) -> Soils {
  let row = max(pages[page].relief, 1u) - 1u;
  if (pagePainted(page)) { let root = paintOver(row, uv).xyz; return Soils(vec4f(share * root * root, 0.0), vec4f(0.0)); }
  return soilsOver(row, uv, share * f32(pages[page].relief != 0u && (pages[page].soils & 255u) != 0u));
}
fn landAround(page: u32, wideM: f32) -> vec2u {
  let land = landUp(Land(page, pagePlace.uv, 0u, vec2f(0.0), 0.0, 1.0), wideM);
  let here = landSoils(land.page, land.uv, 1.0 - land.part);
  let above = landSoils(land.above, land.uvAbove, land.part);
  let low = here.low + above.low;
  return vec2u(pack4x8unorm(select(low, sqrt(low), pagePainted(page))), pack4x8unorm(here.high + above.high));
}

const SKY_KNOWN = 0x800000u;
@compute @workgroup_size(8, 8) fn groundSky(@builtin(global_invocation_id) id: vec3u) {
  let pixel = id.xy + vec2u(0u, skySlice.rowStart);
  let size = textureDimensions(groundIdentity);
  if (any(pixel >= size) || id.y >= skySlice.rows) { return; }
  let identity = textureLoad(groundIdentity, pixel, 0);
  var known = vec4u(0u);
  if (identity.x != 0u) {
    let page = identity.x - 1u;
    if (pages[page].shell.w > 0.0) {
      let shape = bitcast<vec4f>(textureLoad(groundShape, pixel, 0));
      let triangle = identity.y & 0x7fffffffu;
      let face = pages[page].facets[triangle];
      let v = views[pages[page].frame];
      let first = pages[page].first + 3u * triangle;
      let eyeM = (apartToEye(first) + apartToEye(first + 1u) + apartToEye(first + 2u)) / 3.0;
      let offsetM = eyeM + shape.w * wayThrough(v, vec2f(pixel) + 0.5 - 0.5 * vec2f(size));
      let nodes = facetNodes(page, triangle);
      let slopes = uvPerM(first, nodes);
      let centreM = vec3f(face.cell) * GROUND_CELL + face.restM;
      let up = normalize(centreM + offsetM);
      let level = offsetM - up * (dot(offsetM, face.normal) / dot(up, face.normal));
      placeLevel = pages[page].tile.y;
      pagePlace.met = true;
      let middle = (nodeUV(nodes.x) + nodeUV(nodes.y) + nodeUV(nodes.z)) / 3.0;
      pagePlace.uv = clamp(middle + vec2f(dot(slopes[0], level), dot(slopes[1], level)), vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
      if (onGlobe(page)) { pagePlace.uv = uvOver(page, up); }
      standOver(page, up, face.altitudeM);
      let body = atmosphere(pages[page].body);
      var suns: array<vec3f, RETURN_SUNS>;
      for (var star = 0u; star < min(body.stars, 23u); star++) {
        let disc = bitcast<vec4f>(sunlight[starStart(body, star)]);
        let sun = normalize(disc.xyz - centreM - offsetM);
        var reaches = f32(dot(sun, shape.xyz) > 0.0);
        if (reaches > 0.0 && pages[page].relief != 0u) { reaches = pageShadow(sun, page); }
        else if (reaches > 0.0) { reaches = facetSun(page, inBasis(pagePlace.basis, sun)); }
        if (reaches == 0.0) { known.x |= 1u << star; }
        if (star < RETURN_SUNS) { suns[star] = inBasis(pagePlace.basis, sun); }
      }
      let sky = openSky(page, inBasis(pagePlace.basis, shape.xyz), suns, min(body.stars, RETURN_SUNS), length(offsetM) / v.focalPx);
      known.x |= SKY_KNOWN | (u32(round(255.0 * clamp(sky.open, 0.0, 1.0))) << 24u);
      known.y = pack4x8unorm(sqrt(sky.returned));
      let around = landAround(page, AROUND_PX * length(offsetM) / v.focalPx);
      known.z = around.x;
      known.w = around.y;
    }
  }
  textureStore(groundSkyOut, pixel, known);
}

fn apartToEye(vertex: u32) -> vec3f {
  let p = vertices[vertex];
  let v = views[p.frame];
  return (apart(v.origin, v.residual, p.high, p.low, v.spare) + v.shift * v.back) * v.metres;
}
