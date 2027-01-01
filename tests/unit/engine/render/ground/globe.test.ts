import { expect, it } from 'vitest';
import { able, drawNative } from '../../../helpers/native';
import { add, cross, dot, len, scale, sub, unit } from '../../../../../src/core/math/vec';
import { CELLS, STORE, direction, faceOf, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { pageRelief } from '../../../../../src/engine/render/ground/relief';
import { pageEntry, reliefCover } from '../../../../../src/engine/render/ground/shader';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import sky from '../../../../../src/engine/render/ground/sky.wgsl?raw';
import sample from '../../../../../src/engine/render/matter/surface/sample.wgsl?raw';
import { surfaceVertexCode } from '../../../../../src/engine/render/matter/surface/shader';
import { ACROSS, BORDER, EDGES_AT, RING_AT, allCovered } from '../../../../../src/engine/render/matter/surface/soil';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround } from '../../../../../src/session/things/ground';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';

const R = 3.595e6, W = 160, H = 100, focal = 137, MOST = 96;
const home = unit([0.3, 0.2, 1] as Vec3), homeEast = unit(cross([0, 1, 0], home)), homeNorth = cross(home, homeEast);
// ridges of many widths, each kept only on ground fine enough to carry it
function heightM(d: Vec3, texel: number) {
  const x = R * dot(d, homeEast), y = R * dot(d, homeNorth);
  let h = 0;
  for (const [wide, high, turn] of [[4e6, 5000, .3], [9e5, 1800, 1.1], [2e5, 900, 2.2], [6e4, 400, .7], [15e3, 200, 1.7]] as const) {
    if (wide < 6 * texel) continue;
    const s = .5 + .5 * Math.sin(2 * Math.PI * (x * Math.cos(turn) + y * Math.sin(turn)) / wide);
    h += high * s * s;
  }
  return h - 5000;
}

function pageOf({ face, level, i, j }: { face: number; level: number; i: number; j: number }) {
  const texel = texelM(R, level), at = (x: number, y: number) => heightM(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)), texel);
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2;
  const height = new Float32Array(2 * STORE * STORE);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length),
    relief: pageRelief({ height }, SIDE, texel) };
}

interface Eye { eye: Vec3; right: Vec3; down: Vec3; back: Vec3; sun: Vec3 }
function eyeOver(place: Vec3, farM: number, aslant = 0): Eye {
  const up = unit(place), right = unit(cross([0, 1, 0], up)), ahead = cross(up, right), back = unit(add(scale(up, Math.cos(aslant)), scale(ahead, -Math.sin(aslant))));
  return { eye: scale(up, farM), right, back, down: cross(back, right).map(x => -x) as Vec3, sun: unit(add(up, scale(right, .6))) };
}
type Visit = 'whole' | 'mixed' | 'roots';
// every page of the first level, and under each quarter of it pages down to a level of its own
const deepest = ({ face, level, i, j }: { face: number; level: number; i: number; j: number }) => level < 2 ? 1 + 5 * (face & 1) : (face * 5 + (i >> level - 2) * 3 + (j >> level - 2) * 7) % 7;
function build(visit: Visit, { eye, right, down, back }: Eye) {
  const late = visit !== 'whole';
  const comes = (job: { face: number; level: number; i: number; j: number }) => visit === 'whole' || !job.level || visit === 'mixed' && job.level <= deepest(job);
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { if (comes(job)) done(pageOf(job) as never, 0); } });
  const view = { eye: scale(eye, 1e-3), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: focal, widthPx: W, heightPx: H };
  let patches = ground.select(view, false, 0);
  const scene = new FlatScene(), frame = universeFrame();
  // pages that have just come still pass over from the ground above them, so all must stand for two looks
  let stood = false;
  for (let k = 0; k < 90; k++) {
    scene.clear();
    ground.askRoots(1);
    for (const patch of patches) ground.flat(scene, 0, patch, view);
    ground.end();
    const more = ground.select(view, false, k * 100);
    const done = more.filter(patch => patch.slot >= 0).length === patches.length && more.length > 6 && (late ? k > 60 : more.every(patch => patch.slot >= 0));
    patches = more.filter(patch => patch.slot >= 0);
    if (done && stood && !ground.passing) break;
    stood = done;
  }
  scene.clear();
  scene.space(frame);
  const parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
  if (!parts.ok) throw new Error('Give a body');
  const made = patches.map(patch => {
    ground.flat(scene, 0, patch, view);
    return { level: 'ground', address: placeKey({ ...parts.value, ground: patch.name }), ends: [scene.patches.count], page: ground.page(patch) };
  });
  const reading = { made, faults: [] as string[], bytes: 0 };
  gatherSoil(reading as never, scene);
  expect(reading.faults).toEqual([]);
  return { scene, patches };
}

const vertex = (raised: boolean) => surfaceVertexCode().replace('override raised: f32 = 0.0', 'const raised: f32 = ' + Number(raised) + '.0')
  .replace('override nearM: f32', 'const nearM: f32 = 0.001').replace(/override fixedPins[^;]*;/, '').replace(/@vertex /g, '').replace(/@builtin\((?:vertex|instance)_index\) /g, '');
const inBasis = sample.split('\n').find(line => line.startsWith('fn inBasis('))!;

it.runIf(able).each([
  ['whole', 'a face', [0.3, 0.2, 1], 14e6, 0], ['roots', 'a corner of the cube', [1, 0.9, 1.1], 14e6, 0], ['mixed', 'a corner of the cube', [1, 0.9, 1.1], 9e6, 0],
  ['whole', 'an edge of the cube', [1, 0.15, 1], 4.2e6, 0], ['mixed', 'an edge of the cube', [1, 0.15, 1], 4.2e6, 0.6], ['mixed', 'a corner of the cube', [1, 0.95, 1.05], 3.75e6, 0.9],
] as const)('meets the ground of a ball at its height, with no hole and nothing beside the ball: %s pages, over %s', (visit, _, place, farM, aslant) => {
  const look = eyeOver([...place], farM, aslant), { eye, right, down, back, sun } = look, { scene, patches } = build(visit, look);
  const views = new Float32Array(24);
  const high = eye.map(Math.fround) as Vec3;
  views.set([...high, 2 / W, ...sub(eye, high), -2 / H, ...right, focal, ...down, 1, ...back, 0]);
  const levels = [...new Set(patches.map(patch => patch.name.level))].sort();
  const used = (rows: { words: Uint32Array; count: number; stride: number }) => rows.words.slice(0, rows.count * rows.stride);
  const vertices = used(scene.patches), soil = used(scene.soil), relief = used(scene.relief), none = new Uint32Array(16);
  const starts: number[] = [];
  for (let slot = 0; slot < scene.soil.count; slot++) for (let k = 0; k < soil[slot * scene.soil.stride + 1]!; k += 3) starts.push(slot, k);
  const list = Uint32Array.from(starts), count = list.length / 2;
  console.log({ pages: patches.length, levels });

  function draw(raised: boolean) {
    const corners = drawNative(reachableShader(vertex(raised) + `
@group(0) @binding(2) var<storage, read> starts: array<vec2u>;
@group(0) @binding(10) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let start = starts[id.x / 3u];
  out[id.x] = vec4f(surfaceVertex(start.y + id.x % 3u, 0x80000000u + start.x).toEyeM, 0.0);
}`), [views, vertices, list, none, none, none, none, none, soil, new Float32Array(64), new Float32Array(12 * count)], [3 * count, 1], 1);
    const cells: number[][] = Array.from({ length: W * H }, () => []);
    const pixel = (p: Vec3) => { const z = -dot(p, back); return z > 1e-3 ? [W / 2 + focal * dot(p, right) / z, H / 2 + focal * dot(p, down) / z] : undefined; };
    const ray = (n: number) => unit(add(add(scale(right, (n % W + .5 - W / 2) / focal), scale(down, (Math.floor(n / W) + .5 - H / 2) / focal)), scale(back, -1)));
    for (let t = 0; t < count; t++) {
      if (allCovered(soil[starts[2 * t]! * scene.soil.stride + EDGES_AT]!)) continue;
      const p = [0, 1, 2].map(k => scale([...corners.slice(12 * t + 4 * k, 12 * t + 4 * k + 3)] as Vec3, -1));
      const seen = p.map(pixel).filter(x => x !== undefined);
      if (!seen.length) continue;
      const whole = seen.length < 3;
      const x0 = whole ? 0 : Math.max(0, Math.floor(Math.min(...seen.map(q => q[0]!)))), x1 = whole ? W - 1 : Math.min(W - 1, Math.ceil(Math.max(...seen.map(q => q[0]!))));
      const y0 = whole ? 0 : Math.max(0, Math.floor(Math.min(...seen.map(q => q[1]!)))), y1 = whole ? H - 1 : Math.min(H - 1, Math.ceil(Math.max(...seen.map(q => q[1]!))));
      const u = sub(p[1]!, p[0]!), v = sub(p[2]!, p[0]!);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = ray(y * W + x), a = cross(d, v), det = dot(u, a);
        if (Math.abs(det) < 1e-12) continue;
        const from = scale(p[0]!, -1), s = dot(from, a) / det, q = cross(from, u), r = dot(d, q) / det;
        if (s >= -1e-9 && r >= -1e-9 && s + r <= 1 + 1e-9 && dot(v, q) / det > 0) cells[y * W + x]!.push(t, s, r);
      }
    }
    const asked = new Float32Array(W * H * 3 * MOST).fill(-1);
    expect(Math.max(...cells.map(cell => cell.length))).toBeLessThanOrEqual(3 * MOST);
    cells.forEach((cell, n) => asked.set(cell, n * 3 * MOST));
    const found = drawNative(reachableShader([vertex(raised), `const BORDER = ${BORDER}i;\nconst ACROSS = ${ACROSS}i;`, reliefCover(), pageEntry(raised), inBasis, sky.slice(sky.indexOf('var<private> placeLevel'), sky.indexOf('const SKY_KNOWN')), `
@group(0) @binding(2) var<storage, read> starts: array<vec2u>;
@group(0) @binding(3) var<storage, read> asked: array<f32>;
@group(0) @binding(11) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = id.y * ${W}u + id.x;
  var best = vec4f(1e30, -1.0, 0.0, 0.0);
  var off = 0.0;
  for (var k = 0u; k < ${MOST}u; k++) {
    let o = 3u * (n * ${MOST}u + k);
    if (asked[o] < 0.0) { break; }
    let start = starts[u32(asked[o])];
    let a = surfaceVertex(start.y, 0x80000000u + start.x);
    let b = surfaceVertex(start.y + 1u, 0x80000000u + start.x);
    let c = surfaceVertex(start.y + 2u, 0x80000000u + start.x);
    var p = a;
    let s = asked[o + 1u];
    let t = asked[o + 2u];
    p.offsetM = a.offsetM + s * (b.offsetM - a.offsetM) + t * (c.offsetM - a.offsetM);
    p.toEyeM = a.toEyeM + s * (b.toEyeM - a.toEyeM) + t * (c.toEyeM - a.toEyeM);
    p.pageUV = a.pageUV + s * (b.pageUV - a.pageUV) + t * (c.pageUV - a.pageUV);
    pageSteps = 0u;
    let met = enterPage(p);
    best.z += f32(pageSteps);
    if (pages[start.x].relief != 0u && !pagePlace.met) { continue; }
    let away = length(met.toEyeM);
    if (away < best.x) {
      let sun = vec3f(${sun.join()});
      placeLevel = pages[start.x].tile.y;
      var suns: array<vec3f, RETURN_SUNS>;
      suns[0] = inBasis(pagePlace.basis, sun);
      let seen = openSky(start.x, inBasis(pagePlace.basis, pagePlace.normal), suns, 1u, away / ${focal.toFixed(1)});
      let page = pages[start.x];
      let above = pageAltitudeM(start.x, pagePlace.uv) - facetAltitudeM(start.x, pagePlace.uv);
      let texel = reliefPages[page.relief - 1u].bounds.w;
      off = f32(above < reliefPages[page.relief - 1u].bounds.x - 0.1 * texel || above > reliefPages[page.relief - 1u].bounds.y + 0.1 * texel);
      best = vec4f(away, f32(start.x) + min(0.99, seen.returned.x), best.z, 2.0 * pageShadow(sun, start.x) + seen.open);
    }
  }
  best.z += 0.5 * off;
  out[n] = best;
}`].join('\n')), [views, vertices, list, asked, none, none, none, none, soil, new Float32Array(64), relief, new Float32Array(4 * W * H)], [W, H], 2);
    let worst: { apartM: number; level?: number; beside?: number[]; texelsFromEdge?: number; pixelM?: number } = { apartM: 0 }, low = Infinity, high = -Infinity, wrong = 0, outside = 0, holes = 0, ground = 0, dark = 0, day = 0, open = 0, off = 0;
    const rows: string[] = [];
    for (let n = 0; n < W * H; n++) {
      const d = ray(n), along = -dot(eye, d), miss = len(add(eye, scale(d, along)));
      if (miss > R - 8e3) { if (miss > R + 4e3 && found[4 * n + 1]! >= 0) outside++; continue; }
      ground++;
      const away = found[4 * n]!, slot = Math.floor(found[4 * n + 1]!), told = found[4 * n + 3]!;
      const p = add(eye, scale(d, along - Math.sqrt(R * R - miss * miss)));
      if (slot < 0) { holes++; if (rows.length < 12) rows.push([n % W, Math.floor(n / W), miss / R].join(' ')); continue; }
      const met = add(eye, scale(d, away)), altitude = len(met) - R, way = unit(met), row = slot * scene.soil.stride, level = soil[row + 5]!;
      low = Math.min(low, altitude); high = Math.max(high, altitude);
      // pages of two levels share out their heights along the line where they meet, so the ground there lies between those of the levels in sight
      const made = levels.map(level => heightM(way, texelM(R, level))), own = heightM(way, texelM(R, level));
      const off = Math.max(0, Math.min(...made) - altitude, altitude - Math.max(...made));
      if (miss < 0.95 * R && off > wrong) { wrong = off; }
      if (miss < 0.95 * R && Math.abs(altitude - own) > worst.apartM) {
        const { u, v } = faceOf(way), wide = 2 ** level, x = (u + 1) / 2 * wide, y = (v + 1) / 2 * wide, across = CELLS * Math.min(x % 1, 1 - x % 1, y % 1, 1 - y % 1);
        worst = { apartM: Math.abs(altitude - own), level, beside: [...soil.slice(row + RING_AT, row + RING_AT + 9)].map(next => next === 0xffffffff ? -1 : soil[next * scene.soil.stride + 5]!), texelsFromEdge: across, pixelM: away / focal };
      }
      if (dot(unit(p), sun) < .17) continue;
      day++;
      dark += Number(told <= 1);
      open += told % 2;
    }
    console.log({ visit, worst, low, high, wrong, outside, raised, triangles: count, ground, holes, off, day, dark, open: open / day, rows });
    return { holes, outside, low, high, wrong };
  }
  const raised = draw(true);
  expect(raised.holes).toBe(0);
  expect(raised.outside, 'nothing outside the ball').toBe(0);
  expect(raised.low).toBeGreaterThan(-5200);
  expect(raised.high).toBeLessThan(3600);
  expect(raised.wrong, 'the height of the ground there').toBeLessThan(200);
}, 240000);
