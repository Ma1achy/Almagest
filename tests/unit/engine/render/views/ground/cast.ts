import { cross, dot, scale, sub, unit } from '../../../../../../src/core/math/vec';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../../src/core/math/geometry/cube';
import { universeFrame, type Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../../src/engine/render/frame/soil';
import { pageRelief } from '../../../../../../src/engine/render/ground/relief';
import { pageEntry, reliefCover } from '../../../../../../src/engine/render/ground/shader';
import { reachableShader } from '../../../../../../src/engine/render/matter/surface/reachable';
import sample from '../../../../../../src/engine/render/matter/surface/sample.wgsl?raw';
import { surfaceVertexCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { ACROSS, BORDER, EDGES_AT, RELIEF_AT, allCovered } from '../../../../../../src/engine/render/matter/surface/soil';
import { shadeTold } from '../../../../../../src/engine/render/views/ground/shade-told';
import type { GroundPicture } from '../../../../../../src/engine/render/views/ground/picture.dev';
import type { GroundView } from '../../../../../../src/kinds/land/planet/land/ground/ask';
import { SIDE } from '../../../../../../src/kinds/land/planet/land/ground/under';
import { pageOf, type PageJob } from '../../../../../../src/kinds/land/planet/land/page/work';
import { LAND_VIEWS } from '../../../../../../src/kinds/land/planet/land/views';
import type { Land } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { oldWorld } from '../../../../../../src/makers/land/planet-sites/made';
import { FlatGround } from '../../../../../../src/session/things/ground';
import { placeKey, placeParts } from '../../../../../../src/universe/address/place-key';
import { drawNative } from '../../../../helpers/native';

export interface Stand { readonly land: Land; readonly radiusM: number; readonly view: GroundView; readonly sun: Vec3 }
/** A recorded place as the page stands there, smaller by the same lens. */
export function standAt(id: string, widthPx: number, heightPx: number): Stand {
  const v = LAND_VIEWS.find(view => view.id === id);
  if (!v) throw Error('Name a recorded view: ' + id);
  const w = oldWorld(v.made), back = scale(unit(v.fwd as Vec3), -1), right = unit(cross(v.fwd as Vec3, v.up as Vec3)), down = scale(cross(back, right), -1);
  return { land: { seed: w.seed, gravity: w.g, oldestGyr: w.age, made: v.made } as Land, radiusM: w.R, sun: unit(v.sun as Vec3),
    view: { eye: scale(v.eye as Vec3, 1e-3), axes: [right, down, back], focalPx: heightPx / 2 / Math.tan(v.fov * Math.PI / 360), widthPx, heightPx } };
}

/** A page of a land told by a law of its own, level by level. */
export function pageFrom(heightM: (way: Vec3, cellM: number) => number, radiusM: number, { face, level, i, j }: Pick<PageJob, 'face' | 'level' | 'i' | 'j'>): Made {
  const cellM = texelM(radiusM, level), at = (x: number, y: number) => heightM(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), cellM);
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), height = new Float32Array(2 * STORE * STORE);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - (lowM + highM) / 2;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length), relief: pageRelief({ height }, SIDE, cellM) };
}

type Made = ReturnType<typeof pageOf>['page'];
export function groundOf({ land, radiusM, view }: Stand, make: (job: PageJob) => Made | undefined = job => pageOf({ ...job, side: SIDE }).page, looks = 200) {
  let asked = 0;
  const ground = new FlatGround(land, radiusM, () => {}, { stop() {}, ask: (job, done) => { const page = make(job); asked++; if (page) done(page, 0); } });
  ground.terms.solving = 'solved';
  let patches = ground.select(view, false, 0);
  for (let k = 1, still = 0; k < looks && still < 3; k++) {
    const before = asked;
    ground.askRoots(1);
    ground.end();
    patches = ground.select(view, false, 100 * k);
    still = asked === before && !ground.passing && patches.every(({ slot }) => slot >= 0) ? still + 1 : 0;
  }
  const scene = new FlatScene(), parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
  if (!parts.ok) throw Error('Give a body');
  scene.space(universeFrame());
  const shown = patches.filter(({ slot }) => slot >= 0);
  const made = shown.map(patch => { ground.flat(scene, 0, patch, view); return { level: 'ground', address: placeKey({ ...parts.value, ground: patch.name }), ends: [scene.patches.count], page: ground.page(patch) }; });
  const reading = { made, faults: [] as string[], bytes: 0 };
  gatherSoil(reading as never, scene);
  if (reading.faults.length) throw Error(reading.faults.join());
  return { ground, scene, patches: shown, late: patches.length - shown.length + Number(ground.passing), asked };
}

const inBasis = sample.split('\n').find(line => line.startsWith('fn inBasis('))!;
const vertex = surfaceVertexCode().replace('override raised: f32 = 0.0', 'const raised: f32 = 1.0').replace('override nearM: f32', 'const nearM: f32 = 0.001')
  .replace(/override fixedPins[^;]*;/, '').replace(/@vertex /g, '').replace(/@builtin\((?:vertex|instance)_index\) /g, '');
const used = (rows: { words: Uint32Array; count: number; stride: number }) => rows.words.slice(0, rows.count * rows.stride);

export interface Cast extends GroundPicture { readonly lit: Float32Array; readonly facet: Int32Array; readonly shadedBy: Int32Array; readonly faces: Float32Array; readonly uv: Float32Array; readonly mostOver: number }
/** Each pixel's ray through the shells of the pages, by the engine's own text: the nearest ground met, how it faces, and whether the sun reaches it. */
export function cast(scene: FlatScene, view: GroundView, sun: Vec3): Cast {
  const { widthPx: W, heightPx: H, focalPx: focal, axes: [right, down, back] } = view, eye = scale(view.eye, 1000);
  const views = new Float32Array(24), high = eye.map(Math.fround) as Vec3;
  views.set([...high, 2 / W, ...sub(eye, high), -2 / H, ...right, focal, ...down, 1, ...back, 0]);
  const vertices = used(scene.patches), soil = used(scene.soil), relief = used(scene.relief), { stride } = scene.soil, none = new Uint32Array(16), starts: number[] = [];
  for (let slot = 0; slot < scene.soil.count; slot++) {
    if (allCovered(soil[slot * stride + EDGES_AT]!)) continue;
    for (let k = 0; k < soil[slot * stride + 1]!; k += 3) starts.push(slot, k);
  }
  const list = Uint32Array.from(starts), count = list.length / 2, LONG = 4096, lines = Math.ceil(3 * count / LONG);
  const corners = drawNative(reachableShader(vertex + `
@group(0) @binding(2) var<storage, read> starts: array<vec2u>;
@group(0) @binding(10) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = min(id.y * ${LONG}u + id.x, ${3 * count - 1}u);
  let start = starts[n / 3u];
  let v = surfaceVertex(start.y + n % 3u, 0x80000000u + start.x);
  out[id.y * ${LONG}u + id.x] = vec4f(v.toEyeM, v.pos.w);
}`), [views, vertices, list, none, none, none, none, none, soil, new Float32Array(64), new Float32Array(4 * LONG * lines)], [LONG, lines], 2);
  const rays = Array.from({ length: W * H }, (_, n) => { const x = (n % W + .5 - W / 2) / focal, y = (Math.floor(n / W) + .5 - H / 2) / focal; return [0, 1, 2].map(k => right[k]! * x + down[k]! * y - back[k]!) as Vec3; });
  const cells: number[][] = Array.from({ length: W * H }, () => []);
  for (let t = 0; t < count; t++) {
    const p = [0, 1, 2].map(k => [-corners[12 * t + 4 * k]!, -corners[12 * t + 4 * k + 1]!, -corners[12 * t + 4 * k + 2]!] as Vec3), z = p.map(q => -dot(q, back));
    if (z.every(d => d <= 0)) continue;
    const near = z.some(d => d < 1e-3), sx = p.map((q, k) => W / 2 + focal * dot(q, right) / z[k]!), sy = p.map((q, k) => H / 2 + focal * dot(q, down) / z[k]!);
    const x0 = near ? 0 : Math.max(0, Math.floor(Math.min(...sx))), x1 = near ? W - 1 : Math.min(W - 1, Math.ceil(Math.max(...sx)));
    const y0 = near ? 0 : Math.max(0, Math.floor(Math.min(...sy))), y1 = near ? H - 1 : Math.min(H - 1, Math.ceil(Math.max(...sy)));
    const u = sub(p[1]!, p[0]!), v = sub(p[2]!, p[0]!), from = scale(p[0]!, -1), q = cross(from, u), e = dot(v, q);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = rays[y * W + x]!, a = cross(d, v), det = dot(u, a);
      if (Math.abs(det) < 1e-12 || e / det <= 0) continue;
      const s = dot(from, a) / det, r = dot(d, q) / det;
      if (s >= -1e-9 && r >= -1e-9 && s + r <= 1 + 1e-9) cells[y * W + x]!.push(t, s, r);
    }
  }
  const mostOver = cells.reduce((most, cell) => Math.max(most, cell.length / 3), 0), ends = new Uint32Array(W * H + 1);
  cells.forEach((cell, n) => { ends[n + 1] = ends[n]! + cell.length / 3; });
  const asked = new Float32Array(Math.max(3, 3 * ends[W * H]!)), ids = new Uint32Array(asked.buffer);
  cells.forEach((cell, n) => { for (let k = 0; k < cell.length; k += 3) { const at = 3 * ends[n]! + k; ids[at] = cell[k]!; asked[at + 1] = cell[k + 1]!; asked[at + 2] = cell[k + 2]!; } });
  const found = drawNative(reachableShader([vertex, `const BORDER = ${BORDER}i;\nconst ACROSS = ${ACROSS}i;`, reliefCover(), shadeTold(pageEntry(true)), inBasis, `
@group(0) @binding(2) var<storage, read> starts: array<vec2u>;
@group(0) @binding(3) var<storage, read> asked: array<vec4u>;
@group(0) @binding(4) var<storage, read> ends: array<u32>;
@group(0) @binding(11) var<storage, read_write> out: array<vec4f>;
fn askedAt(i: u32) -> u32 { return asked[i / 4u][i % 4u]; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let part = id.y % 3u;
  let n = (id.y / 3u) * ${W}u + id.x;
  var shape = vec4f(0.0, 0.0, 0.0, 1e30);
  var told = vec4f(-1.0, 0.0, 0.0, 0.0);
  var shade = vec4f(-1.0);
  for (var k = ends[n]; k < ends[n + 1u]; k++) {
    let start = starts[askedAt(3u * k)];
    let a = surfaceVertex(start.y, 0x80000000u + start.x);
    let b = surfaceVertex(start.y + 1u, 0x80000000u + start.x);
    let c = surfaceVertex(start.y + 2u, 0x80000000u + start.x);
    var p = a;
    let s = bitcast<f32>(askedAt(3u * k + 1u));
    let t = bitcast<f32>(askedAt(3u * k + 2u));
    p.offsetM = a.offsetM + s * (b.offsetM - a.offsetM) + t * (c.offsetM - a.offsetM);
    p.toEyeM = a.toEyeM + s * (b.toEyeM - a.toEyeM) + t * (c.toEyeM - a.toEyeM);
    p.pageUV = a.pageUV + s * (b.pageUV - a.pageUV) + t * (c.pageUV - a.pageUV);
    pageSteps = 0u;
    let seen = enterPage(p);
    if (pages[start.x].relief != 0u && !pagePlace.met) { continue; }
    let away = length(seen.toEyeM);
    if (away >= shape.w) { continue; }
    var normal = pages[start.x].facets[seen.triangle].normal;
    if (pagePlace.met) { normal = pagePlace.normal; }
    shape = vec4f(normal, away);
    let sun = vec3f(${sun.join()});
    let faces = dot(normal, sun);
    var lit = 0.0;
    shadedBy = NO_ROW;
    if (faces > 0.0) { lit = faces * pageShadow(sun, start.x); }
    told = vec4f(f32(start.x), lit, select(-1.0, f32(pageFacet(pagePlace.uv)), pagePlace.met), faces);
    shade = vec4f(-1.0, pagePlace.uv, 0.0);
    if (shadedBy != NO_ROW) { shade.x = f32(shadedBy); }
  }
  out[id.y * ${W}u + id.x] = select(select(shade, told, part == 1u), shape, part == 0u);
}`].join('\n')), [views, vertices, list, ids.length % 4 ? Uint32Array.from([...ids, 0, 0, 0].slice(0, 4 * Math.ceil(ids.length / 4))) : ids, ends, none, none, none, soil, new Float32Array(64), relief, new Float32Array(12 * W * H)], [W, 3 * H], 3);
  const page = new Int32Array(W * H), awayM = new Float32Array(W * H), normal = new Float32Array(3 * W * H), lit = new Float32Array(W * H), facet = new Int32Array(W * H), shadedBy = new Int32Array(W * H), faces = new Float32Array(W * H), uv = new Float32Array(2 * W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = y * W + x, o = 4 * (3 * y * W + x), t = 4 * ((3 * y + 1) * W + x), towards: Vec3 = [found[o]!, found[o + 1]!, found[o + 2]!];
    page[n] = found[t]!; awayM[n] = found[o + 3]!; lit[n] = found[t + 3]! > 0 ? found[t + 1]! : -1; facet[n] = found[t + 2]!; faces[n] = found[t + 3]!; shadedBy[n] = found[4 * ((3 * y + 2) * W + x)]!; uv.set(found.subarray(4 * ((3 * y + 2) * W + x) + 1, 4 * ((3 * y + 2) * W + x) + 3), 2 * n);
    normal.set([dot(towards, right), dot(towards, down), dot(towards, back)], 3 * n);
  }
  const pages = Array.from({ length: scene.soil.count }, (_, slot) => { const [face, level, i, j] = soil.subarray(slot * stride + 4, slot * stride + 8); return { level: level!, address: [face, level, i, j].join('/'), relief: soil[slot * stride + RELIEF_AT] !== 0 }; });
  return { widthPx: W, heightPx: H, focalPx: focal, pages, page, awayM, normal, lit, facet, shadedBy, faces, uv, mostOver };
}
