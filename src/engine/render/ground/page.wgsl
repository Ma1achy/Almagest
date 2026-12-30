struct PageRay { row: u32, share: f32, uv: vec2f, along: vec2f, heightM: f32, climb: f32 }

fn pageNodeM(row: u32, cell: vec2u) -> f32 { return reliefPages[row].offsetsM[(cell.y + 1u) * RELIEF_STORE + cell.x + 1u]; }

fn pageHeightM(row: u32, uv: vec2f) -> f32 {
  let at = clamp(uv + 1.0, vec2f(0.0), vec2f(RELIEF_CELLS + 2.0));
  let cell = vec2u(at);
  let f = at - vec2f(cell);
  let i = cell.y * RELIEF_STORE + cell.x;
  let above = mix(reliefPages[row].offsetsM[i], reliefPages[row].offsetsM[i + 1u], f.x);
  let below = mix(reliefPages[row].offsetsM[i + RELIEF_STORE], reliefPages[row].offsetsM[i + RELIEF_STORE + 1u], f.x);
  return mix(above, below, f.y);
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
    let gapM = r.heightM + r.climb * t;
    let block = vec2u(vec2f(cell) / RELIEF_BLOCK);
    let blockOut = max(((vec2f(block) + ahead) * RELIEF_BLOCK - r.uv) * way, vec2f(0.0)) * per;
    let leaves = min(min(blockOut.x, blockOut.y), last);
    let topM = reliefPages[r.row].blocks[block.y * RELIEF_SIDE + block.x].w;
    if (min(gapM, r.heightM + r.climb * leaves) > r.share * topM) {
      if (leaves >= last) { break; }
      t = max(leaves, t + t * 1e-6);
      continue;
    }
    let out = max((vec2f(cell) + ahead - r.uv) * way, vec2f(0.0)) * per;
    let end = min(min(out.x, out.y), last);
    let a = pageNodeM(r.row, cell);
    let b = pageNodeM(r.row, cell + vec2u(1u, 0u)) - a;
    let c = pageNodeM(r.row, cell + vec2u(0u, 1u)) - a;
    let d = pageNodeM(r.row, cell + vec2u(1u, 1u)) - a - b - c;
    let p = at - vec2f(cell);
    let sunkM = r.share * (a + b * p.x + c * p.y + d * p.x * p.y) - gapM;
    if (sunkM >= 0.0) { return t; }
    let rise = r.share * (b * r.along.x + c * r.along.y + d * (p.x * r.along.y + p.y * r.along.x)) - r.climb;
    let bend = r.share * d * r.along.x * r.along.y;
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

struct PagePlace { met: bool, movedM: f32, normal: vec3f, basis: mat3x3f, du: vec2f, dv: vec2f, uv: vec2f, steep: vec2f, facet: vec3f, plane: vec2f }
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

fn alongRay(vertex: SurfaceVertex, movedM: f32) -> SurfaceVertex {
  var p = vertex;
  let moveM = -normalize(p.toEyeM) * movedM;
  let face = pages[p.page].facets[p.triangle];
  let up = uprightAt(p);
  let level = moveM - up * (dot(moveM, face.normal) / dot(up, face.normal));
  p.offsetM += moveM;
  p.toEyeM -= moveM;
  p.pageUV = clamp(p.pageUV + vec2f(dot(p.uPerM, level), dot(p.vPerM, level)), vec2f(0.0), vec2f(1.0));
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
  return p;
}

fn enterPage(vertex: SurfaceVertex) -> SurfaceVertex {
  pagePlace = PagePlace();
  let page = vertex.page;
  let relief = pages[page].relief;
  let face = pages[page].facets[vertex.triangle];
  if (relief == 0u) { return vertex; }
  let row = relief - 1u;
  let share = pages[page].detailShare;
  let up = uprightAt(vertex);
  pagePlace.basis = pageBasis(up);
  let normal = inBasis(pagePlace.basis, face.normal);
  if (normal.z <= 0.0) { return vertex; }
  let direction = inBasis(pagePlace.basis, -normalize(vertex.toEyeM));
  pagePlace.du = acrossGround(vertex.uPerM, normal);
  pagePlace.dv = acrossGround(vertex.vPerM, normal);
  let along = vec2f(dot(pagePlace.du, direction.xy), dot(pagePlace.dv, direction.xy));
  var uv = clamp(vertex.pageUV, vec2f(0.0), vec2f(1.0)) * RELIEF_CELLS;
  let plane = pagePlane(row, vertex.triangle, uv);
  let raisedM = dot(inBasis(pagePlace.basis, vertex.offsetM), normal) / normal.z;
  let fall = dot(direction, normal) / normal.z;
  var back = 0.0;
  // #place unraised
  uv -= along * back;
  var ray = PageRay(row, share, uv, along, 0.0, fall + share * dot(plane.xy, along));
  ray.heightM = raisedM + share * plane.z - ray.climb * back;
  let t = meetPage(ray, 1e30);
  if (t < 0.0) { return vertex; }
  pagePlace.met = true;
  pagePlace.movedM = t - back;
  pagePlace.facet = normal;
  pagePlace.plane = plane.xy;
  let at = clamp(uv + along * t, vec2f(0.0), vec2f(RELIEF_CELLS));
  // source: the old engine's land.wgsl, lie_on: the slope of a page is taken over one texel
  let steep = vec2f(pageHeightM(row, at + vec2f(0.5, 0.0)) - pageHeightM(row, at - vec2f(0.5, 0.0)),
    pageHeightM(row, at + vec2f(0.0, 0.5)) - pageHeightM(row, at - vec2f(0.0, 0.5)));
  let rest = share * (steep - plane.xy);
  let slope = rest.x * pagePlace.du + rest.y * pagePlace.dv - normal.xy / normal.z;
  pagePlace.steep = steep;
  pagePlace.uv = at;
  pagePlace.normal = pagePlace.basis * normalize(vec3f(-slope, 1.0));
  var p = alongRay(vertex, pagePlace.movedM);
  p.pageUV = at / RELIEF_CELLS;
  return p;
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

// source: a fiftieth of a texel keeps the ground a ray leaves from standing in its own light
const PAGE_LIFT = 0.02;
fn pageShadow(sun: vec3f, page: u32) -> f32 {
  if (!pagePlace.met) { return 1.0; }
  let row = pages[page].relief - 1u;
  let share = pages[page].detailShare;
  let direction = inBasis(pagePlace.basis, sun);
  let along = vec2f(dot(pagePlace.du, direction.xy), dot(pagePlace.dv, direction.xy));
  let climb = dot(direction, pagePlace.facet) / pagePlace.facet.z + share * dot(pagePlace.plane, along);
  let heightM = share * pageHeightM(row, pagePlace.uv) + PAGE_LIFT * reliefPages[row].bounds.w;
  return select(0.0, 1.0, meetPage(PageRay(row, share, pagePlace.uv, along, heightM, climb), 1e30) < 0.0);
}
