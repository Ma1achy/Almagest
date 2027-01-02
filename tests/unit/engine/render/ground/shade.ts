import { drawNative } from '../../../helpers/native';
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
import { ACROSS, BORDER, COVERED_AT, EDGES_AT } from '../../../../../src/engine/render/matter/surface/soil';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import type { PageName } from '../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround } from '../../../../../src/session/things/ground';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';

const R = 1e5, COARSE = 7, FINE = COARSE + 1;
const base = unit([.31, .23, 1] as Vec3), east = unit(cross([0, 1, 0], base)), north = cross(base, east);
/** Two long ridges with a trough between them and slow waves along them, wide enough for the texels of every page that shows them. */
function heightM(d: Vec3) {
  const x = R * dot(d, east), y = R * dot(d, north), wave = 160 * Math.sin(y / 700);
  const ridge = (at: number, high: number) => high * Math.exp(-(((x + wave - at) / 330) ** 2));
  return ridge(-480, 240 + 40 * Math.sin(y / 520)) + ridge(480, 210) + 12 * Math.sin(x / 260 + y / 340);
}
type Height = (d: Vec3) => number;
function pageOf({ face, level, i, j }: Omit<PageName, 'ball'>, high: Height) {
  const at = (x: number, y: number) => high(direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y)));
  const nodes = Float64Array.from({ length: (SIDE + 1) ** 2 }, (_, n) => at(n % (SIDE + 1) * CELLS / SIDE, Math.floor(n / (SIDE + 1)) * CELLS / SIDE));
  const lowM = Math.min(...nodes), highM = Math.max(...nodes), middleM = (lowM + highM) / 2, height = new Float32Array(2 * STORE * STORE);
  for (let y = 0; y < STORE; y++) for (let x = 0; x < STORE; x++) height[2 * (y * STORE + x)] = at(x - 1, y - 1) - middleM;
  return { heightM: nodes, lowM, highM, names: ['dust'], shares: new Float32Array(nodes.length).fill(1), waters: new Float32Array(nodes.length), relief: pageRelief({ height }, SIDE, texelM(R, level)) };
}

// the finest pages stand on one side of a line through the middle of the ridges alone
const edge = Math.floor(2 ** COARSE * (faceOf(base).u + 1) / 2);
function land(high: Height = heightM) {
  const ground = new FlatGround({ seed: 1, gravity: 1, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { if (job.level < FINE || job.level === FINE && job.i >> 1 >= edge) done(pageOf(job, high) as never, 0); } });
  const eye = scale(base, R + 6000), back = base, right = east, down = cross(back, right).map(x => -x) as Vec3;
  const view = { eye: scale(eye, 1e-3), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: 1600, widthPx: 2400, heightPx: 2400 };
  let patches = ground.select(view, false, 0);
  for (let k = 0; k < 60; k++) { ground.askRoots(1); ground.end(); patches = ground.select(view, false, k * 100).filter(({ slot }) => slot >= 0); }
  const scene = new FlatScene(), parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
  if (!parts.ok) throw new Error('Give a body');
  scene.space(universeFrame());
  const made = patches.map(patch => { ground.flat(scene, 0, patch, view); return { level: 'ground', address: placeKey({ ...parts.value, ground: patch.name }), ends: [scene.patches.count], page: ground.page(patch) }; });
  gatherSoil({ made, faults: [], bytes: 0 } as never, scene);
  return scene;
}

const inBasis = sample.split('\n').find(line => line.startsWith('fn inBasis('))!;
const vertex = surfaceVertexCode().replace('override raised: f32 = 0.0', 'const raised: f32 = 1.0').replace('override nearM: f32', 'const nearM: f32 = 0.001').replace(/override fixedPins[^;]*;/, '').replace(/@vertex /g, '').replace(/@builtin\((?:vertex|instance)_index\) /g, '');

export interface Shade { open: number; returned: number; level: number; page: number }
/** The sky and the light sent back that a row of places sees, a pixel apart, in the shade of a low sun. */
export function shadeAlong() {
  const scene = land(), used = (rows: { words: Uint32Array; count: number; stride: number }) => rows.words.slice(0, rows.count * rows.stride);
  const soil = used(scene.soil), relief = used(scene.relief), { stride } = scene.soil, tiles = new Map<string, number>();
  for (let slot = 0; slot < scene.soil.count; slot++) tiles.set(soil.subarray(slot * stride + 4, slot * stride + 8).join('/'), slot);
  const pixelM = texelM(R, FINE) / 1.2, { face } = faceOf(base), sun = unit(add(scale(base, .35), east));
  const lines = Array.from({ length: 9 }, (_, k) => (k - 4) * 90), COUNT = 700, asked = new Float32Array(8 * COUNT * lines.length), rows: { level: number; page: number }[] = [];
  lines.forEach((y, line) => { for (let n = 0; n < COUNT; n++) {
    // lines run askew over the edges, along the shaded side of the ridges
    const t = (n - COUNT / 2) * pixelM, way = unit(add(add(base, scale(east, (.8 * t - .3 * y) / R)), scale(north, (.6 * t + y) / R))), { u, v } = faceOf(way);
    for (let level = FINE; level >= 0; level--) {
      const wide = 2 ** level, i = Math.floor((u + 1) / 2 * wide), j = Math.floor((v + 1) / 2 * wide), slot = tiles.get([face, level, i, j].join('/')), x = (u + 1) / 2 * wide - i, z = (v + 1) / 2 * wide - j;
      if (slot === undefined || soil[slot * stride + EDGES_AT]! >> COVERED_AT >> Number(x >= .5) + 2 * Number(z >= .5) & 1) continue;
      const h = heightM(way), slope = (to: Vec3) => (heightM(unit(add(way, scale(to, 2 / R)))) - h) / 2;
      const normal = unit(sub(way, add(scale(east, slope(east)), scale(north, slope(north)))));
      asked.set([...normal, slot, x * CELLS, z * CELLS, pixelM, 0], 8 * (line * COUNT + n));
      rows.push({ level, page: slot });
      break;
    }
  } });
  const total = rows.length, dirs = new Float32Array(4 * total);
  lines.forEach((y, line) => { for (let n = 0; n < COUNT; n++) { const t = (n - COUNT / 2) * pixelM, way = unit(add(add(base, scale(east, (.8 * t - .3 * y) / R)), scale(north, (.6 * t + y) / R))); dirs.set(way, 4 * (line * COUNT + n)); } });
  const none = new Uint32Array(16), out = drawNative(reachableShader([vertex, `const BORDER = ${BORDER}i;\nconst ACROSS = ${ACROSS}i;`, reliefCover(), pageEntry(true), inBasis, sky.slice(sky.indexOf('var<private> placeLevel'), sky.indexOf('const SKY_KNOWN')), `
@group(0) @binding(2) var<storage, read> dirs: array<vec4f>;
@group(0) @binding(3) var<storage, read> asked: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = id.x;
  let a = asked[2u * n];
  let b = asked[2u * n + 1u];
  let page = u32(a.w);
  let up = dirs[n].xyz;
  placeLevel = pages[page].tile.y;
  pagePlace.met = true;
  pagePlace.uv = b.xy;
  standOver(page, up, 0.0);
  var suns: array<vec3f, RETURN_SUNS>;
  suns[0] = inBasis(pagePlace.basis, vec3f(${sun.join()}));
  let seen = openSky(page, inBasis(pagePlace.basis, a.xyz), suns, 1u, b.z);
  out[n] = vec4f(seen.open, seen.returned.x, 0.0, 0.0);
}`].join('\n')), [new Float32Array(24), used(scene.patches), dirs, asked, none, none, none, none, soil, new Float32Array(64), relief, new Float32Array(4 * total)], [total, 1], 2);
  const found: Shade[] = rows.map((row, n) => ({ ...row, open: out[4 * n]!, returned: out[4 * n + 1]! }));
  let within = 0, across = 0, over = 0, levels = 0;
  // a step counts by what it has over the steps before and after it, so that light which only changes fast is no edge
  for (let n = 2; n < total - 1; n++) if (n % COUNT > 1 && n % COUNT < COUNT - 1) {
    const a = found[n - 1]!, b = found[n]!, jump = (of: 'open' | 'returned') => Math.abs(b[of] - a[of] - (a[of] - found[n - 2]![of] + found[n + 1]![of] - b[of]) / 2), step = Math.max(jump('open'), jump('returned'));
    if (a.level !== b.level) { levels++; over = Math.max(over, step); } else if (a.page !== b.page) across = Math.max(across, step); else within = Math.max(within, step);
  }
  const TOLD = 97;
  let missedOpen = 0, missedReturned = 0, truly = 0, told = 0, asks = 0;
  for (let n = 0; n < total; n += TOLD) {
    const truth = shadeOf([dirs[4 * n]!, dirs[4 * n + 1]!, dirs[4 * n + 2]!], sun);
    asks++; missedOpen += Math.abs(truth.open - found[n]!.open); missedReturned += Math.abs(truth.returned - found[n]!.returned); truly += truth.returned; told += found[n]!.returned;
  }
  return { found, within, across, over, levels, missedOpen: missedOpen / asks, missedReturned: missedReturned / asks, truly: truly / asks, told: told / asks, seen: [Math.min(...found.map(s => s.open)), Math.max(...found.map(s => s.returned))] };
}

/** Ground a tenth of a texel apart behind a step so many texels high, with the sun over it by so much of its way: which places are dark, from the edge of the step on. */
export function behindStep(texels: number, sunUp: number) {
  const texel = texelM(R, FINE), wide = 2 ** FINE * CELLS, { face, u } = faceOf(base), edgeU = (Math.floor((u + 1) / 2 * wide) + .5) * 2 / wide - 1;
  const scene = land(d => faceOf(d).face === face && faceOf(d).u > edgeU ? texels * texel : 0), used = (rows: { words: Uint32Array; count: number; stride: number }) => rows.words.slice(0, rows.count * rows.stride);
  const soil = used(scene.soil), relief = used(scene.relief), { stride } = scene.soil, { v } = faceOf(base), COUNT = 160, dirs = new Float32Array(4 * COUNT), asked = new Float32Array(4 * COUNT);
  const i = Math.floor((edgeU + 1) / 2 * 2 ** FINE), j = Math.floor((v + 1) / 2 * 2 ** FINE);
  let slot = 0;
  while ([face, FINE, i, j].some((n, k) => soil[slot * stride + 4 + k] !== n)) if (++slot === scene.soil.count) throw Error('Stand the page of the step');
  const place = (n: number) => { const atU = edgeU - (n / 10 - 2) * 2 / wide; return { way: unit(direction(face, atU, v)), x: ((atU + 1) / 2 * 2 ** FINE - i) * CELLS, y: ((v + 1) / 2 * 2 ** FINE - j) * CELLS }; };
  for (let n = 0; n < COUNT; n++) { const { way, x, y } = place(n); dirs.set(way, 4 * n); asked.set([x, y, slot], 4 * n); }
  const toward = unit(sub(place(0).way, place(COUNT - 1).way)), sun = unit(add(toward, scale(base, sunUp - dot(toward, base)))), none = new Uint32Array(16);
  const out = drawNative(reachableShader([vertex, `const BORDER = ${BORDER}i;\nconst ACROSS = ${ACROSS}i;`, reliefCover(), pageEntry(true), inBasis, `
@group(0) @binding(2) var<storage, read> dirs: array<vec4f>;
@group(0) @binding(3) var<storage, read> asked: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = asked[id.x];
  let page = u32(a.z);
  let sun = vec3f(${sun.join()});
  pagePlace.met = true;
  pagePlace.uv = a.xy;
  standOver(page, dirs[id.x].xyz, 0.0);
  let steep = pageSteep(pages[page].relief - 1u, a.xy);
  let slope = steep.x * pagePlace.du + steep.y * pagePlace.dv;
  out[id.x] = vec4f(pageShadow(sun, page) * f32(dot(vec3f(-slope, 1.0), inBasis(pagePlace.basis, sun)) > 0.0), 0.0, 0.0, 0.0);
}`].join('\n')), [new Float32Array(24), used(scene.patches), dirs, asked, none, none, none, none, soil, new Float32Array(64), relief, new Float32Array(4 * COUNT)], [COUNT, 1], 2);
  return Array.from({ length: COUNT }, (_, n) => ({ behind: n / 10 - 2, dark: out[4 * n]! < .5 }));
}

/** The same two, worked out from the land itself: sixty-four ways, fine steps, and each place in sight followed to the sun. */
export function shadeOf(way: Vec3, sun: Vec3): Pick<Shade, 'open' | 'returned'> {
  const slopeOf = (at: Vec3) => { const h = heightM(at), of = (to: Vec3) => (heightM(unit(add(at, scale(to, 2 / R)))) - h) / 2; return unit(sub(at, add(scale(east, of(east)), scale(north, of(north))))); };
  const normal = slopeOf(way), from = scale(way, R + heightM(way)), WAYS = 64;
  let open = 1, returned = 0;
  for (let k = 0; k < WAYS; k++) {
    const angle = 2 * Math.PI * (k + .5) / WAYS, to = add(scale(east, Math.cos(angle)), scale(north, Math.sin(angle)));
    let highest = 0;
    for (let away = 3; away < 6000; away *= 1.06) {
      const there = unit(add(from, scale(to, away))), spot = scale(there, R + heightM(there)), seen = dot(unit(sub(spot, from)), normal);
      if (seen <= highest) continue;
      const share = (seen * seen - highest * highest) / WAYS;
      highest = seen;
      open -= share;
      const faces = dot(slopeOf(there), sun);
      if (faces <= 0) continue;
      let clear = 1;
      for (let t = 4; t < 3000 && clear; t *= 1.05) { const p = add(spot, scale(sun, t)); if (len(p) < R + heightM(unit(p))) clear = 0; }
      returned += share * faces * clear;
    }
  }
  return { open, returned };
}
