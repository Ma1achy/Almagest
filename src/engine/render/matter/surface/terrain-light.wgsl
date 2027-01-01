fn sentOf(row: u32) -> vec3f { return select(vec3f(substance_row(row).sent), vec3f(0.0), row == NO_ROW); }
fn flatSent(row: u32) -> vec3f {
  let r = unpack_material(row);
  var sent = r.share.x * sentOf(r.sub.x) + r.share.y * sentOf(r.sub.y) + r.share.z * sentOf(r.sub.z) + r.share.w * sentOf(r.sub.w);
  if (r.film != NO_ROW && r.film_um > 0.0) {
    let f = substance_row(r.film);
    sent = mix(f.sent, sent, exp(-2e-6 * r.film_um * (f.loss + f.scatter)));
  }
  return sent;
}

var<private> soilSent: array<vec3f, 8>;
fn readSoils(body: u32) {
  for (var k = 0u; k < 8u; k++) {
    let row = soilRow(body, k);
    if (row != NO_ROW) { soilSent[k] = flatSent(row); }
  }
}

fn diffuseReturn(page: u32, triangle: u32, shaft: Shaft) -> vec3f {
  let neighbour = pages[page].facets[triangle];
  let weights = soilWeights(soilNode(page, triangle, 0u));
  var sent = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) { sent += weights[k] * soilSent[k]; }
  return sent * (shaft.sky + shaft.visible * shaft.flux * clamp(dot(neighbour.normal, shaft.sun), 0.0, 1.0));
}
var<private> openHere: f32 = 1.0;
var<private> returnedHere: vec4f;
struct TerrainLight { visible: f32, open: f32, bounce: vec3f, reflected: vec3f }

// source: projected solid angle integral of a Lambertian hemisphere, eight azimuth sectors
fn terrainLight(page: u32, triangle: u32, shaft: Shaft, mirrorRay: vec3f) -> TerrainLight {
  let face = pages[page].facets[triangle];
  let square = i32(triangle / 2u);
  let centre = vec2i(square % SOIL_SIDE, square / SOIL_SIDE) + vec2i(BORDER);
  let slope = dot(face.normal, shaft.sun);
  let sun = shaft.sun - face.normal * slope;
  let directions = array<vec2i, 8>(vec2i(1,0), vec2i(1,1), vec2i(0,1), vec2i(-1,1), vec2i(-1,0), vec2i(-1,-1), vec2i(0,-1), vec2i(1,-1));
  var result = TerrainLight(shaft.visible, 1.0, vec3f(0.0), vec3f(0.0));
  var best = -2.0;
  var reflected = -2.0;
  for (var i = 0u; i < 8u; i++) {
    var horizon = -1.0;
    var toward = vec3f(0.0);
    var hit = NO_ROW;
    for (var step = 1; step <= BORDER; step++) {
      let cell = centre + directions[i] * step;
      let slot = pages[page].halo[cell.x + cell.y * ACROSS];
      if (slot == NO_ROW) { continue; }
      let other = pages[slot / (FACETS / 2u)].facets[2u * (slot % (FACETS / 2u)) + triangle % 2u];
      let offset = vec3f(other.cell - face.cell) * GROUND_CELL + (other.restM - face.restM);
      let ray = normalize(offset);
      let height = dot(ray, face.normal);
      if (height > horizon) { horizon = height; toward = ray; hit = slot; }
    }
    if (hit == NO_ROW) { continue; }
    let azimuth = normalize(toward - face.normal * horizon);
    let alignment = dot(sun, azimuth);
    if (alignment > best) {
      best = alignment;
      result.visible = min(shaft.visible, discAbove(slope - max(0.0, horizon), sin(shaft.radiusRad)));
    }
    let mirror = dot(azimuth, mirrorRay);
    let fraction = clamp(horizon, 0.0, 1.0) * clamp(horizon, 0.0, 1.0) / 8.0;
    if (fraction > 0.0 || mirror > reflected) {
      let back = diffuseReturn(hit / (FACETS / 2u), 2u * (hit % (FACETS / 2u)) + triangle % 2u, shaft);
      result.open -= fraction;
      result.bounce += fraction * back;
      if (mirror > reflected) { reflected = mirror; result.reflected = back / 3.14159265; }
    }
  }
  return result;
}

// source: the same integral over the horizon of each pixel, ground/sky.wgsl; the ground in sight is taken to send back what the land around sends back in the mean
// a side of a stone that turns from the sky sees the ground before it, though the ground it lies on sees none; the more of the sky hills hide, the more they are what it sees
const HILLS_FROM = 0.1;
fn seenLight(star: u32, sent: vec3f, shaft: Shaft, level: f32) -> TerrainLight {
  let hidden = 1.0 - openHere;
  let returned = returnedHere[min(star, 3u)] * f32(star < 4u);
  let bounce = sent * (hidden * shaft.sky + returned * shaft.visible * shaft.flux);
  let before = sent * (openHere * shaft.sky + level * shaft.visible * shaft.flux);
  return TerrainLight(shaft.visible, openHere, bounce, mix(before, bounce / max(hidden, 1.0 / 255.0), clamp(hidden / HILLS_FROM, 0.0, 1.0)) / 3.14159265);
}
fn sentBack(body: u32, shares: array<vec4f, 2>) -> vec3f {
  var sent = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let row = soilRow(body, k);
    let share = shares[k >> 2u][k & 3u];
    if (share > 0.0 && row != NO_ROW) { sent += share * flatSent(row); }
  }
  return sent / max(dot(shares[0] + shares[1], vec4f(1.0)), 1e-6);
}
