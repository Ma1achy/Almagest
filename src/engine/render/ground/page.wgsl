struct PageRay { row: u32, share: f32, uv: vec2f, along: vec2f, heightM: f32, climb: f32, bend: f32, gone: u32 }
fn rayOverM(r: PageRay, t: f32) -> f32 { return r.heightM + (r.climb + r.bend * t) * t; }
fn pageQuarter(at: vec2f) -> u32 { let half = vec2u(step(vec2f(0.5), at)); return half.x + 2u * half.y; }

fn pageNodeM(row: u32, cell: vec2u) -> f32 { return reliefPages[row].offsetsM[(cell.y + 1u) * RELIEF_STORE + cell.x + 1u]; }

fn pageHeightM(row: u32, uv: vec2f) -> f32 {
  let at = clamp(uv + 1.0, vec2f(0.0), vec2f(RELIEF_CELLS + 2.0));
  let cell = vec2u(at);
  let f = at - vec2f(cell);
  let i = cell.y * RELIEF_STORE + cell.x;
  let h = vec4f(reliefPages[row].offsetsM[i], reliefPages[row].offsetsM[i + 1u], reliefPages[row].offsetsM[i + RELIEF_STORE], reliefPages[row].offsetsM[i + RELIEF_STORE + 1u]);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}

// source: Amanatides and Woo 1987 over blocks and cells, and the quadratic a ray makes over a bilinear cell (Ramsey, Potter and Hansen 2004)
fn meetPage(r: PageRay, reachM: f32) -> f32 {
  let ahead = step(vec2f(0.0), r.along);
  let way = 2.0 * ahead - 1.0;
  let per = 1.0 / max(abs(r.along), vec2f(1e-20));
  let room = max((RELIEF_CELLS * ahead - r.uv) * way, vec2f(0.0)) * per;
  let last = min(min(room.x, room.y), reachM);
  let nudge = 1e-4 * way;
  var t = 0.0;
  for (var i = 0u; i < PAGE_STEPS; i++) {
    pageSteps++;
    let at = r.uv + r.along * t;
    let cell = vec2u(clamp(at + nudge, vec2f(0.0), vec2f(RELIEF_CELLS - 1.0)));
    let gapM = rayOverM(r, t);
    let climb = r.climb + 2.0 * r.bend * t;
    let tile = vec2u(vec2f(cell) / RELIEF_BLOCK);
    let blockOut = max((vec2f(tile) * RELIEF_BLOCK + ahead * RELIEF_BLOCK - r.uv) * way, vec2f(0.0)) * per;
    let leaves = min(min(blockOut.x, blockOut.y), last);
    let topM = reliefPages[r.row].blocks[tile.y * RELIEF_SIDE + tile.x].w;
    let gone = ((r.gone >> pageQuarter((vec2f(cell) + 0.5) / RELIEF_CELLS)) & 1u) != 0u;
    let lowest = select(t, clamp(-0.5 * r.climb / r.bend, t, max(t, leaves)), r.bend > 0.0);
    if (gone || min(min(gapM, rayOverM(r, leaves)), rayOverM(r, lowest)) > r.share * topM) {
      if (leaves >= last) { break; }
      t = max(leaves, t + t * 1e-6);
      continue;
    }
    let leaving = max((vec2f(cell) + ahead - r.uv) * way, vec2f(0.0)) * per;
    let end = min(min(leaving.x, leaving.y), last);
    let a = pageNodeM(r.row, cell);
    let b = pageNodeM(r.row, cell + vec2u(1u, 0u)) - a;
    let c = pageNodeM(r.row, cell + vec2u(0u, 1u)) - a;
    let d = pageNodeM(r.row, cell + vec2u(1u, 1u)) - a - b - c;
    let p = at - vec2f(cell);
    let sunkM = r.share * (a + b * p.x + c * p.y + d * p.x * p.y) - gapM;
    if (sunkM >= 0.0) { return t; }
    let rise = r.share * (b * r.along.x + c * r.along.y + d * (p.x * r.along.y + p.y * r.along.x)) - climb;
    let bend = r.share * d * r.along.x * r.along.y - r.bend;
    let square = rise * rise - 4.0 * bend * sunkM;
    if (square >= 0.0) {
      let q = -0.5 * (rise + select(-sqrt(square), sqrt(square), rise >= 0.0));
      let first = select(1e30, sunkM / q, q != 0.0);
      let second = select(1e30, q / bend, bend != 0.0);
      let near = min(select(first, 1e30, first < 0.0), select(second, 1e30, second < 0.0));
      if (t + near <= end) { return t + near; }
    }
    if (end >= last) { break; }
    t = max(end, t + t * 1e-6);
  }
  return -1.0;
}
var<private> pageSteps: u32;

struct PagePlace { met: bool, movedM: f32, normal: vec3f, basis: mat3x3f, du: vec2f, dv: vec2f, uv: vec2f, steep: vec2f }
var<private> pagePlace: PagePlace;

fn uprightAt(p: SurfaceVertex) -> vec3f {
  let face = pages[p.page].facets[p.triangle];
  return normalize(vec3f(face.cell) * GROUND_CELL + face.restM + p.offsetM);
}

fn pageBasis(up: vec3f) -> mat3x3f {
  let x = normalize(select(vec3f(up.y, -up.x, 0.0), vec3f(0.0, up.z, -up.y), abs(up.z) > 0.9));
  return mat3x3f(x, cross(up, x), up);
}

fn acrossGround(perM: vec3f, normal: vec3f) -> vec2f {
  let slope = inBasis(pagePlace.basis, perM) * RELIEF_CELLS;
  return slope.xy - slope.z * normal.xy / normal.z;
}

fn pageFacet(uv: vec2f) -> u32 {
  let at = clamp(uv / RELIEF_CELLS, vec2f(0.0), vec2f(1.0)) * f32(SOIL_SIDE);
  let square = min(vec2u(at), vec2u(u32(SOIL_SIDE) - 1u));
  let f = at - vec2f(square);
  return 2u * (square.y * u32(SOIL_SIDE) + square.x) + u32(f.x + f.y > 1.0);
}

fn layNode(p: ptr<function, SurfaceVertex>, index: u32, part: f32) {
  let laid = pages[(*p).page].deposits[index];
  (*p).low += part * pages[(*p).page].nodes[index].low;
  (*p).high += part * pages[(*p).page].nodes[index].high;
  (*p).fields += part * pages[(*p).page].nodes[index].fields;
  (*p).bed += part * laid.bed;
  (*p).climate += part * laid.climate;
  (*p).flow += part * laid.flow;
  (*p).shoreM += part * laid.shoreM;
}

// source: Olano and Baker 2010 (LEAN), slopes finer than a texel spread the light as roughness does
var<private> pageSlope2: f32;
fn alongRay(vertex: SurfaceVertex, movedM: f32) -> SurfaceVertex {
  var p = vertex;
  let moveM = -normalize(p.toEyeM) * movedM;
  let face = pages[p.page].facets[p.triangle];
  let up = uprightAt(p);
  let level = moveM - up * (dot(moveM, face.normal) / dot(up, face.normal));
  p.offsetM += moveM;
  p.toEyeM -= moveM;
  p.pageUV = clamp(p.pageUV + vec2f(dot(p.uPerM, level), dot(p.vPerM, level)), vec2f(0.0), vec2f(1.0));
  if (onGlobe(p.page)) { p.pageUV = uvOver(p.page, uprightAt(p)) / RELIEF_CELLS; }
  p.triangle = pageFacet(p.pageUV * RELIEF_CELLS);
  let own = pages[p.page].facets[p.triangle];
  p.offsetM += vec3f(face.cell - own.cell) * GROUND_CELL + (face.restM - own.restM);
  let xy = p.pageUV * f32(SOIL_SIDE);
  let f = xy - vec2f(min(vec2u(xy), vec2u(u32(SOIL_SIDE) - 1u)));
  let second = p.triangle & 1u;
  let part = mix(vec3f(1.0 - f.x - f.y, f.x, f.y), vec3f(1.0 - f.x, 1.0 - f.y, f.x + f.y - 1.0), f32(second));
  let square = p.triangle / 2u;
  let first = square + square / u32(SOIL_SIDE);
  let side = u32(SOIL_SIDE) + 1u;
  // source: gridFaces, the corner of a square, the one beside it and the one below, and across the diagonal the one below, the one beside and the last
  let nodes = first + vec3u(second * side, 1u, side + second);
  p.low = vec4f(0.0); p.high = vec4f(0.0); p.fields = vec4f(0.0);
  p.bed = vec4f(0.0); p.climate = vec4f(0.0); p.flow = vec4f(0.0); p.shoreM = vec4f(0.0);
  layNode(&p, nodes.x, part.x);
  layNode(&p, nodes.y, part.y);
  layNode(&p, nodes.z, part.z);
  if ((pages[p.page].soils & 0x80000000u) != 0u) {
    let at = p.pageUV * f32(FIELD_SIDE - 1u);
    let cell = min(vec2u(at), vec2u(FIELD_SIDE - 2u));
    let g = at - vec2f(cell);
    let i = cell.y * FIELD_SIDE + cell.x;
    let r = pages[p.page].relief - 1u;
    let near = mix(unpack4x8unorm(reliefPages[r].fields[i]), unpack4x8unorm(reliefPages[r].fields[i + 1u]), g.x);
    let next = mix(unpack4x8unorm(reliefPages[r].fields[i + FIELD_SIDE]), unpack4x8unorm(reliefPages[r].fields[i + FIELD_SIDE + 1u]), g.x);
    let here = mix(near, next, g.y);
    p.fields = vec4f(here.y, p.fields.y, here.z, here.w);
    pageSlope2 = here.x * here.x;
  }
// #place heat-begin
  if ((pages[p.page].soils & 0x40000000u) != 0u) { p.fields.y = pageKelvin(p.page, p.pageUV, length(p.toEyeM)); }
// #place heat-end
  return p;
}

// source: the old engine's land.wgsl, lie_on: the slope of a page is taken over one texel
fn pageSteep(row: u32, at: vec2f) -> vec2f {
  return vec2f(pageHeightM(row, at + vec2f(0.5, 0.0)) - pageHeightM(row, at - vec2f(0.5, 0.0)),
    pageHeightM(row, at + vec2f(0.0, 0.5)) - pageHeightM(row, at - vec2f(0.0, 0.5)));
}

// source: OURS, down to here a texel is an 8000th of the radius or wider, and 24 bits tell a place in it to a thousandth
const GLOBE_LEVELS = 8u;
fn onGlobe(page: u32) -> bool { return pages[page].shell.w > 0.0 && pages[page].tile.y <= GLOBE_LEVELS; }

// source: core/math/geometry/cube.ts onFace, how a face of the cube measures a ball: how many texels a page goes by for each radian round it
fn texelsOver(page: u32, up: vec3f) -> mat2x3f {
  let tile = pages[page].tile;
  let axis = tile.x >> 1u;
  let first = (axis + 1u) % 3u;
  let second = (axis + 2u) % 3u;
  var u = vec3f(0.0);
  var v = vec3f(0.0);
  u[first] = 1.0;
  v[second] = 1.0;
  u[axis] = -up[first] / up[axis];
  v[axis] = -up[second] / up[axis];
  let scale = 0.5 * RELIEF_CELLS * exp2(f32(tile.y)) / abs(up[axis]);
  return mat2x3f(scale * u, scale * v);
}
fn uvAround(page: u32, up: vec3f) -> vec2f {
  let tile = pages[page].tile;
  let axis = tile.x >> 1u;
  let at = vec2f(up[(axis + 1u) % 3u], up[(axis + 2u) % 3u]) / abs(up[axis]);
  return (0.5 * (at + 1.0) * exp2(f32(tile.y)) - vec2f(tile.zw)) * RELIEF_CELLS;
}
fn uvOver(page: u32, up: vec3f) -> vec2f { return clamp(uvAround(page, up), vec2f(0.0), vec2f(RELIEF_CELLS)); }
fn wayOver(page: u32, uv: vec2f) -> vec3f {
  let tile = pages[page].tile;
  let axis = tile.x >> 1u;
  let at = 2.0 * (vec2f(tile.zw) + uv / RELIEF_CELLS) * exp2(-f32(tile.y)) - 1.0;
  var way = vec3f(0.0);
  way[axis] = 1.0 - 2.0 * f32(tile.x & 1u);
  way[(axis + 1u) % 3u] = at.x;
  way[(axis + 2u) % 3u] = at.y;
  return normalize(way);
}
fn standOver(page: u32, up: vec3f, altitudeM: f32) {
  let over = texelsOver(page, up);
  let radiusM = pages[page].shell.w + altitudeM;
  pagePlace.basis = pageBasis(up);
  pagePlace.du = inBasis(pagePlace.basis, over[0]).xy / radiusM;
  pagePlace.dv = inBasis(pagePlace.basis, over[1]).xy / radiusM;
}

const GLOBE_PARTS = 12u;
// source: OURS, a page as wide as a part of the ball is met on the ball itself: the ray is cut by the four planes from the middle of the ball through the edges of the page and by the balls its highest and lowest ground lie on, and goes over the page in short parts, each a parabola over the ground between two places that are exact; metres from the vertex, or as good as never
fn meetGlobe(vertex: SurfaceVertex, toward: vec3f, row: u32) -> f32 {
  let page = vertex.page;
  let face = pages[page].facets[vertex.triangle];
  let origin = vec3f(face.cell) * GROUND_CELL + face.restM + vertex.offsetM;
  let tile = pages[page].tile;
  let axis = tile.x >> 1u;
  let middleM = pages[page].shell.w + pages[page].shell.z;
  let share = pages[page].detailShare;
  let high = length(origin);
  let along = dot(origin, toward);
  let topM = pages[page].shell.w + bitcast<f32>(pages[page].ring[10]);
  // source: OURS, a tenth of a texel below the lowest ground, for on flat ground the balls of the highest and the lowest are one and leave the ray no way between them
  let lowM = pages[page].shell.w + bitcast<f32>(pages[page].ring[9]) - 0.1 * reliefPages[row].bounds.w;
  let within = along * along - (high - topM) * (high + topM);
  if (within <= 0.0) { return 1e30; }
  var begin = max(-along - sqrt(within), -length(vertex.toEyeM));
  var end = -along + sqrt(within);
  let under = along * along - (high - lowM) * (high + lowM);
  if (under > 0.0 && -along - sqrt(under) >= begin) { end = -along - sqrt(under); }
  // source: OURS, a hundredth of a texel over each edge, for the page beside is cut by the same plane in 24 bits
  let least = 2.0 * (vec2f(tile.zw) - 0.01 / RELIEF_CELLS) * exp2(-f32(tile.y)) - 1.0;
  let most = 2.0 * (vec2f(tile.zw) + 1.0 + 0.01 / RELIEF_CELLS) * exp2(-f32(tile.y)) - 1.0;
  let side = 1.0 - 2.0 * f32(tile.x & 1u);
  let place = vec3f(origin[(axis + 1u) % 3u], origin[(axis + 2u) % 3u], side * origin[axis]);
  let way = vec3f(toward[(axis + 1u) % 3u], toward[(axis + 2u) % 3u], side * toward[axis]);
  let gaps = vec4f(place.xy - least * place.z, most * place.z - place.xy);
  let rates = vec4f(way.xy - least * way.z, most * way.z - way.xy);
  for (var k = 0u; k < 4u; k++) {
    if (rates[k] == 0.0) { if (gaps[k] < 0.0) { return 1e30; } continue; }
    let crosses = -gaps[k] / rates[k];
    if (rates[k] > 0.0) { begin = max(begin, crosses); } else { end = min(end, crosses); }
  }
  if (begin >= end) { return 1e30; }
  // source: OURS, within so short a part a straight line over the page is a twentieth of a texel from the way of the ray
  let parts = clamp(ceil((end - begin) / (0.05 * exp2(-0.5 * f32(tile.y)) * middleM)), 1.0, f32(GLOBE_PARTS));
  let widthM = (end - begin) / parts;
  var from_ = origin + toward * begin;
  var fromUv = uvOver(page, normalize(from_));
  var fromM = length(from_);
  let perWidth = 1.0 / widthM;
  for (var k = 0u; k < GLOBE_PARTS && f32(k) < parts; k++) {
    let startM = begin + widthM * f32(k);
    let to = origin + toward * (startM + widthM);
    let toUv = uvOver(page, normalize(to));
    let toM = length(to);
    let go = (toUv - fromUv) / widthM;
    let climb = dot(from_, toward) / fromM;
    let plane = (1.0 - share) * pagePlane(row, pageFacet(0.5 * (fromUv + toUv)), fromUv);
    let bend = ((toM - fromM) * perWidth - climb) * perWidth;
    let t = meetPage(PageRay(row, share, fromUv, go, fromM - middleM - plane.z, climb - dot(plane.xy, go), bend, (pages[page].edges >> COVERED_AT) & 15u), widthM);
    if (t >= 0.0) {
      pagePlace.uv = clamp(fromUv + go * t, vec2f(0.0), vec2f(RELIEF_CELLS));
      return startM + t;
    }
    from_ = to;
    fromUv = toUv;
    fromM = toM;
  }
  return 1e30;
}

fn enterPage(vertex: SurfaceVertex) -> SurfaceVertex {
  pagePlace = PagePlace();
  let page = vertex.page;
  let relief = pages[page].relief;
  let face = pages[page].facets[vertex.triangle];
  if (relief == 0u) { return vertex; }
  let row = relief - 1u;
  let share = pages[page].detailShare;
  let toward = -normalize(vertex.toEyeM);
  var at = vec2f(0.0);
  var plane = vec3f(0.0);
  var normal = vec3f(0.0, 0.0, 1.0);
  if (onGlobe(page)) {
    let movedM = meetGlobe(vertex, toward, row);
    if (movedM >= 1e30) { return vertex; }
    pagePlace.movedM = movedM;
    at = pagePlace.uv;
    plane = pagePlane(row, pageFacet(at), at);
  } else {
    let up = uprightAt(vertex);
    pagePlace.basis = pageBasis(up);
    normal = inBasis(pagePlace.basis, face.normal);
    if (normal.z <= 0.0) { return vertex; }
    let direction = inBasis(pagePlace.basis, toward);
    pagePlace.du = acrossGround(vertex.uPerM, normal);
    pagePlace.dv = acrossGround(vertex.vPerM, normal);
    let along = vec2f(dot(pagePlace.du, direction.xy), dot(pagePlace.dv, direction.xy));
    var uv = clamp(vertex.pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
    plane = pagePlane(row, vertex.triangle, uv);
    let raisedM = dot(vertex.offsetM, face.normal) / normal.z;
    let fall = dot(direction, normal) / normal.z;
    let ballM = select(0.0, pages[page].shell.w + face.altitudeM, pages[page].shell.w > 0.0);
    var back = 0.0;
    // #place unraised
    uv -= along * back;
    let climb = fall + share * dot(plane.xy, along);
    let bulge = ballBulge(ballM, vertex.triangle, uv, direction.xy);
    let t = meetPage(PageRay(row, share, uv, along, raisedM + share * plane.z - climb * back - bulge.x, climb - bulge.y, -bulge.z, (pages[page].edges >> COVERED_AT) & 15u), 1e30);
    if (t < 0.0) { return vertex; }
    pagePlace.movedM = t - back;
    at = clamp(uv + along * t, vec2f(0.0), vec2f(RELIEF_CELLS));
  }
  pagePlace.met = true;
  var steep = pageSteep(row, at);
  let own = ownShare(page, length(vertex.toEyeM) + pagePlace.movedM);
  if (own < 1.0) { steep = mix(0.5 * pageSteep(reliefAbove(page) - 1u, uvAbove(page, at)), steep, own); }
  // source: on a ball a slope is what its heights rise along the ground there, whatever its facets lean; a flat page has only its facets
  let bent = pages[page].shell.w > 0.0;
  var p = alongRay(vertex, pagePlace.movedM);
  if (bent) { standOver(page, uprightAt(p), pages[page].shell.z + pageHeightM(row, at)); }
  let rest = share * (steep - plane.xy) + select(vec2f(0.0), plane.xy, bent);
  let slope = rest.x * pagePlace.du + rest.y * pagePlace.dv - select(normal.xy / normal.z, vec2f(0.0), bent);
  pagePlace.steep = steep;
  pagePlace.uv = at;
  pagePlace.normal = pagePlace.basis * normalize(vec3f(-slope, 1.0));
  p.pageUV = at / RELIEF_CELLS;
  return p;
}

fn acrossM(texels: vec2f) -> vec2f {
  let du = pagePlace.du;
  let dv = pagePlace.dv;
  return vec2f(texels.x * dv.y - texels.y * du.y, texels.y * du.x - texels.x * dv.x) / (du.x * dv.y - du.y * dv.x);
}
struct FacetCircle { fromM: vec2f, wide2: f32 }
// source: a triangle whose corners lie on a ball is square to it at the centre of the circle through them; here the way from that centre, and the square of the circle's radius
fn facetCircle(triangle: u32, uv: vec2f) -> FacetCircle {
  let stride = RELIEF_CELLS / f32(SOIL_SIDE);
  let square = triangle / 2u;
  let second = f32(triangle & 1u);
  let corner = (vec2f(f32(square % u32(SOIL_SIDE)), f32(square / u32(SOIL_SIDE))) + second) * stride;
  let along = acrossM(vec2f(stride, 0.0) * (1.0 - 2.0 * second));
  let down = acrossM(vec2f(0.0, stride) * (1.0 - 2.0 * second));
  let half = 0.5 * vec2f(dot(along, along), dot(down, down));
  let centre = vec2f(half.x * down.y - half.y * along.y, half.y * along.x - half.x * down.x) / (along.x * down.y - along.y * down.x);
  return FacetCircle(acrossM(uv - corner) - centre, dot(centre, centre));
}
// source: the ball leans on by the way from there over its radius
fn ballLean(radiusM: f32, triangle: u32, uv: vec2f) -> vec2f { return facetCircle(triangle, uv).fromM / radiusM; }
// source: the height of an arc over its chord, (c^2 - x^2) / 2R, along a ray that goes by `way` metres across the ground for each metre: at its start, its slope, and what it gains with the square of the way
fn ballBulge(radiusM: f32, triangle: u32, uv: vec2f, way: vec2f) -> vec3f {
  if (radiusM <= 0.0) { return vec3f(0.0); }
  let circle = facetCircle(triangle, uv);
  return vec3f(0.5 * (circle.wide2 - dot(circle.fromM, circle.fromM)), -dot(circle.fromM, way), -0.5 * dot(way, way)) / radiusM;
}

fn pagePlane(row: u32, triangle: u32, uv: vec2f) -> vec3f {
  let stride = u32(RELIEF_CELLS) / u32(SOIL_SIDE);
  let square = triangle / 2u;
  let corner = vec2u(square % u32(SOIL_SIDE), square / u32(SOIL_SIDE)) * stride;
  let second = (triangle & 1u) != 0u;
  let origin = pageNodeM(row, corner + select(vec2u(0u), vec2u(stride), second));
  let right = pageNodeM(row, corner + vec2u(stride, 0u));
  let down = pageNodeM(row, corner + vec2u(0u, stride));
  let gradient = select(vec2f(right, down) - origin, origin - vec2f(down, right), second) / f32(stride);
  return vec3f(gradient, origin + dot(gradient, uv - vec2f(corner) - select(0.0, f32(stride), second)));
}

// source: OURS, a tenth of a texel, under a quarter of a pixel, keeps ground that a sun only grazes from standing in the light of its own next facet (Chiang, Li and Burley 2019)
const PAGE_LIFT = 0.1;
struct PageBeside { page: u32, uv: vec2f, wider: f32 }
fn quadAt(uv: vec2f, outward: vec2f) -> vec2i { return vec2i(floor(uv * (f32(SOIL_SIDE) / RELIEF_CELLS) + 0.01 * outward)) + vec2i(BORDER); }
fn pageAt(page: u32, uv: vec2f, outward: vec2f) -> u32 {
  let quad = quadAt(uv, outward);
  if (any(quad < vec2i(0)) || any(quad >= vec2i(ACROSS))) { return NO_ROW; }
  let slot = pages[page].halo[quad.x + quad.y * ACROSS];
  return select(slot / (FACETS / 2u), NO_ROW, slot == NO_ROW);
}
fn besidePage(page: u32, uv: vec2f, outward: vec2f) -> PageBeside {
  let next = pageAt(page, uv, outward);
  if (next == NO_ROW) { return PageBeside(NO_ROW, uv, 1.0); }
  let here = pages[page].tile;
  let there = pages[next].tile;
  let quad = quadAt(uv, outward);
  if (next == page && all(quad >= vec2i(BORDER)) && all(quad < vec2i(ACROSS - BORDER))) { return PageBeside(page, uv, 1.0); }
  if (here.x != there.x || next == page) { return PageBeside(NO_ROW, uv, 1.0); }
  return fromBeside(page, next, uv);
}
fn besideLevel(page: u32, uv: vec2f) -> PageBeside {
  let to = select(vec2i(0), vec2i(1), uv > vec2f(RELIEF_CELLS)) - select(vec2i(0), vec2i(1), uv < vec2f(0.0));
  if (all(to == vec2i(0))) { return PageBeside(page, uv, 1.0); }
  let next = pages[page].ring[(3 * (to.y + 1) + to.x + 1) % 9];
  if (next == NO_ROW || pages[next].tile.x != pages[page].tile.x) { return PageBeside(page, uv, 1.0); }
  return fromBeside(page, next, uv);
}
fn fromBeside(page: u32, next: u32, uv: vec2f) -> PageBeside {
  let here = pages[page].tile;
  let there = pages[next].tile;
  let finer = i32(there.y) - i32(here.y);
  let scale = exp2(f32(finer));
  if (finer >= 0) {
    let shift = (vec2i(here.zw) << vec2u(u32(finer))) - vec2i(there.zw);
    return PageBeside(next, uv * scale + vec2f(shift) * RELIEF_CELLS, scale);
  }
  let shift = vec2i(here.zw) - (vec2i(there.zw) << vec2u(u32(-finer)));
  return PageBeside(next, (uv + vec2f(shift) * RELIEF_CELLS) * scale, scale);
}

// source: longer than any shadow on a world, short enough for its square in 32 bits
const REACH_M = 1e7;
// source: a straight line past the middle of a ball in polar form, r = r0 cos(a) / cos(a + turn), how far it has risen when it has gone round by the turn
fn rayRiseM(radiusM: f32, elevation: f32, turn: f32) -> f32 {
  return radiusM * 2.0 * sin(elevation + 0.5 * turn) * sin(0.5 * turn) / cos(elevation + turn);
}
// source: OURS, a chord over a fortieth of a radian leaves a ray 0.00008 of a radius too high at its middle, and a sixth more at each step lets 24 go round the ball
const FIRST_TURN = 0.025;
const NEXT_TURN = 0.15;
// source: OURS, the page whose ground hid the sun at the last asking
var<private> shadedBy: u32 = NO_ROW;
fn pageShadow(sun: vec3f, start: u32) -> f32 {
  if (!pagePlace.met) { return 1.0; }
  let direction = inBasis(pagePlace.basis, sun);
  var page = start;
  let up = pagePlace.basis[2];
  var uv = pagePlace.uv;
  if (pages[page].tile.y <= GLOBE_LEVELS) { uv = uvOver(page, up); }
  var along = vec2f(dot(pagePlace.du, direction.xy), dot(pagePlace.dv, direction.xy));
  let first = pages[page].relief - 1u;
  let startM = pages[page].shell.z + pageHeightM(first, uv) + PAGE_LIFT * reliefPages[first].bounds.w;
  let radiusM = pages[page].shell.w + startM;
  let level = max(length(direction.xy), 1e-6);
  let elevation = atan2(direction.z, level);
  let toward = (sun - direction.z * up) / level;
  var s = 0.0;
  var heightM = startM;
  for (var k = 0u; k < SHADOW_PAGES; k++) {
    let outward = 2.0 * step(vec2f(0.0), along) - 1.0;
    // source: OURS, a page with finer ones on some quarters is left at its middle lines, for its own ground is not drawn on those
    let part = select(RELIEF_CELLS, 0.5 * RELIEF_CELLS, ((pages[page].edges >> COVERED_AT) & 15u) != 0u);
    let side = clamp(part * (floor((uv + 1e-3 * outward) / part) + step(vec2f(0.0), along)), vec2f(0.0), vec2f(RELIEF_CELLS));
    let room = max((side - uv) * outward, vec2f(0.0)) / max(abs(along), vec2f(1e-20));
    let spanM = min(min(room.x, room.y), REACH_M);
    let widthM = min(spanM, FIRST_TURN * radiusM / level + NEXT_TURN * s);
    let end = s + widthM;
    let turn = end * level / radiusM;
    if (elevation + turn > 1.5) { return 1.0; }
    let endM = startM + rayRiseM(radiusM, elevation, turn);
    let relief = pages[page].relief;
    if (relief != 0u) {
      if (meetPage(PageRay(relief - 1u, 1.0, uv, along, heightM - pages[page].shell.z, (endM - heightM) / max(widthM, 1e-20), 0.0, 0u), widthM) >= 0.0) { shadedBy = page; return 0.0; }
    } else {
      let middle = clamp(uv + 0.5 * along * widthM, vec2f(0.0), vec2f(RELIEF_CELLS - 1.0)) * (f32(SOIL_SIDE) / RELIEF_CELLS);
      let square = vec2u(middle);
      if (0.5 * (heightM + endM) < pages[page].facets[2u * (square.y * u32(SOIL_SIDE) + square.x)].altitudeM) { shadedBy = page; return 0.0; }
    }
    s = end;
    heightM = endM;
    uv += along * widthM;
    if (pages[page].tile.y <= GLOBE_LEVELS) {
      if (widthM >= spanM) { page = pageAt(page, uv, outward * step(room, vec2f(widthM))); }
      if (page == NO_ROW) { break; }
      let here = up * cos(turn) + toward * sin(turn);
      let over = texelsOver(page, here);
      uv = uvOver(page, here);
      let way = (toward * cos(turn) - up * sin(turn)) * (level / radiusM);
      along = vec2f(dot(way, over[0]), dot(way, over[1]));
      continue;
    }
    if (widthM < spanM) { continue; }
    let next = besidePage(page, uv, outward * step(room, vec2f(widthM)));
    if (next.page == NO_ROW) { break; }
    page = next.page;
    uv = clamp(next.uv, vec2f(0.0), vec2f(RELIEF_CELLS));
    along *= next.wider;
  }
  // source: beyond the ground at hand a ray that still falls is hidden if it passes under the ball
  let falls = elevation < 0.0 && s * level / radiusM < -elevation;
  return f32(!falls || radiusM * cos(elevation) >= pages[start].shell.w);
}
