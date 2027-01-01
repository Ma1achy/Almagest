import { expect, it } from 'vitest';
import { able, drawNative } from '../../../helpers/native';
import { add, cross, dot, len, scale, sub, unit } from '../../../../../src/core/math/vec';
import { CELLS, STORE, direction, faceOf, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { BOUNDS_WORDS, pageRelief } from '../../../../../src/engine/render/ground/relief';
import { pageEntry, reliefCover } from '../../../../../src/engine/render/ground/shader';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import sky from '../../../../../src/engine/render/ground/sky.wgsl?raw';
import sample from '../../../../../src/engine/render/matter/surface/sample.wgsl?raw';
import { surfaceVertexCode } from '../../../../../src/engine/render/matter/surface/shader';
import { ACROSS, BORDER, COVERED, COVERED_AT, EDGES_AT, RELIEF_AT, SHELL_AT, allCovered } from '../../../../../src/engine/render/matter/surface/soil';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { FlatGround } from '../../../../../src/session/things/ground';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';

const R = 1e6, W = 160, H = 90, focal = 150, MOST = 48;
const base = unit([0.3, 0.2, 1] as Vec3);
const east = unit(cross([0, 1, 0], base)), north = cross(base, east);
// ridges of many widths, each kept only on ground fine enough to carry it
function heightM(d: Vec3, texel: number) {
  const x = R * dot(d, east), y = R * dot(d, north);
  let h = 0;
  for (const [wide, high, turn] of [[4000, 260, .3], [900, 50, 1.1], [220, 14, 2.2], [60, 4, .7], [15, 1, 1.7]] as const) {
    if (wide < 6 * texel) continue;
    const s = .5 + .5 * Math.sin(2 * Math.PI * (x * Math.cos(turn) + y * Math.sin(turn)) / wide);
    h += high * s * s;
  }
  return h;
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

const eye = scale(base, R + heightM(base, 1) + 25), back = unit(sub(scale(base, .16), east)), right = unit(cross(scale(base, 1), back)), down = cross(back, right).map(x => -x) as Vec3;

const sun = unit(add(scale(base, .4), east));

function build(late: boolean) {
  const ground = new FlatGround({ seed: 1, gravity: 9, oldestGyr: 1 }, R, () => {}, { stop() {}, ask: (job, done) => { if (!late || job.level < 3 || !(job.i & job.j & 1)) done(pageOf(job) as never, 0); } });
  const view = { eye: scale(eye, 1e-3), axes: [right, down, back] as [Vec3, Vec3, Vec3], focalPx: focal, widthPx: W, heightPx: H };
  let patches = ground.select(view, false, 0);
  const scene = new FlatScene(), frame = universeFrame();
  // pages that have just come still pass over from the ground above them, so all must stand for two looks
  let stood = false;
  for (let k = 0; k < 40; k++) {
    scene.clear();
    ground.askRoots(1);
    for (const patch of patches) ground.flat(scene, 0, patch, view);
    ground.end();
    const more = ground.select(view, false, k * 100);
    const done = more.filter(patch => patch.slot >= 0).length === patches.length && more.length > 6 && (late ? k > 20 : more.every(patch => patch.slot >= 0));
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

it.runIf(able).each([[false, true], [true, true], [false, false], [true, false]])('meets the ground of every page, with no hole and no ridge left out where levels meet; one page of four late: %s; from the shell around it: %s', (late, raised) => {
  const { scene, patches } = build(late);
  const partly = patches.filter(({ edges }) => edges & COVERED && !allCovered(edges));
  expect(partly.length > 5).toBe(late);
  const views = new Float32Array(24);
  const high = eye.map(Math.fround) as Vec3;
  views.set([...high, 2 / W, ...sub(eye, high), -2 / H, ...right, focal, ...down, 1, ...back, 0]);
  const used = (rows: { words: Uint32Array; count: number; stride: number }) => rows.words.slice(0, rows.count * rows.stride);
  const vertices = used(scene.patches), soil = used(scene.soil), relief = used(scene.relief), none = new Uint32Array(16);
  const starts: number[] = [];
  for (let slot = 0; slot < scene.soil.count; slot++) for (let k = 0; k < soil[slot * scene.soil.stride + 1]!; k += 3) starts.push(slot, k);
  const list = Uint32Array.from(starts), count = list.length / 2;
  expect(new Set(patches.map(patch => patch.name.level)).size).toBeGreaterThan(6);

  function draw() {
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
    const tiles = new Map<string, number>();
    for (let slot = 0; slot < scene.soil.count; slot++) if (relief.length && soil[slot * scene.soil.stride + RELIEF_AT]) tiles.set(soil.subarray(slot * scene.soil.stride + 4, slot * scene.soil.stride + 8).join('/'), slot);
    const reals = new Float32Array(soil.buffer), sheets = new Float32Array(relief.buffer);
    // the ground as its pages draw it, which at their rims is what the pages beside them have too
    const drawnM = (way: Vec3, texel: number) => {
      const { face, u, v } = faceOf(way);
      for (let level = 0; level < 24; level++) {
        const wide = 2 ** level, i = Math.min(wide - 1, Math.floor((u + 1) / 2 * wide)), j = Math.min(wide - 1, Math.floor((v + 1) / 2 * wide)), slot = tiles.get([face, level, i, j].join('/'));
        if (slot === undefined) continue;
        const at = slot * scene.soil.stride, x = (u + 1) / 2 * wide - i, y = (v + 1) / 2 * wide - j;
        if (soil[at + EDGES_AT]! >> COVERED_AT >> Number(x >= .5) + 2 * Number(y >= .5) & 1) continue;
        const a = Math.min(CELLS - 1, Math.floor(x * CELLS)), b = Math.min(CELLS - 1, Math.floor(y * CELLS)), s = x * CELLS - a, t = y * CELLS - b, o = (soil[at + RELIEF_AT]! - 1) * scene.relief.stride + BOUNDS_WORDS + (b + 1) * STORE + a + 1;
        return reals[at + SHELL_AT + 2]! + (1 - t) * ((1 - s) * sheets[o]! + s * sheets[o + 1]!) + t * ((1 - s) * sheets[o + STORE]! + s * sheets[o + STORE + 1]!);
      }
      return heightM(way, texel);
    };
    const wrong: Record<string, number> = {};
    let agree = 0, dark = 0, near = 0, apart = 0, hidden = 0, returned = 0, returnApart = 0, holes = 0, off = 0, strayed = 0, flat = 0, passed = 0, ground = 0, steps = 0;
    for (let n = 0; n < W * H; n++) {
      const d = ray(n), away = found[4 * n]!, slot = Math.floor(found[4 * n + 1]!), told1 = found[4 * n + 1]! - slot;
      steps += Math.floor(found[4 * n + 2]!);
      flat += 2 * (found[4 * n + 2]! % 1);
      const altitude = (t: number, texel: number) => { const p = add(eye, scale(d, t)); return len(p) - R - heightM(unit(p), texel); };
      if (slot < 0) { if (dot(d, base) < -0.06) holes++; continue; }
      ground++;
      const level = soil[slot * scene.soil.stride + 5]!, texel = texelM(R, level);
      // beside a page that is late the ground passes over to what that one's place has, so there it is the drawn ground that a ray must meet
      const met = add(eye, scale(d, away));
      if (Math.abs(late ? len(met) - R - drawnM(unit(met), texel) : altitude(away, texel)) > texel) off++;
      const at = faceOf(unit(met)), within = [at.u, at.v].map(c => { const x = (c + 1) / 2 * 2 ** level; return Math.min(x - Math.floor(x), Math.ceil(x) - x); });
      if (Math.min(...within) > .25 && Math.abs(altitude(away, texel)) > texel) strayed++;
      if (away < 2e4 && n % 7 === 0) {
        const foot = unit(add(eye, scale(d, away))), from = scale(foot, R + drawnM(foot, texel) + .1 * texel);
        let lit = 1;
        for (let t = .1 * texel; t < 5000 && lit; t += Math.max(.1 * texel, t / 300)) { const p = add(from, scale(sun, t)); if (len(p) - R < drawnM(unit(p), Math.max(texel, t / 200))) lit = 0; }
        near++;
        dark += 1 - lit;
        const told = found[4 * n + 3]!, seen = Number(told > 1);
        agree += Number(lit === seen);
        const up = Math.hypot(...foot) ? foot : base, x = unit(cross(north, up)), y = cross(up, x), h0 = drawnM(foot, texel);
        const at = (a: number, b: number) => (late ? drawnM : heightM)(unit(add(scale(foot, R), add(scale(x, a), scale(y, b)))), Math.max(texel, Math.hypot(a, b) / 24));
        const slope = unit(add(up, scale(add(scale(x, (at(texel, 0) - at(-texel, 0)) / (2 * texel)), scale(y, (at(0, texel) - at(0, -texel)) / (2 * texel))), -1)));
        let open = 1, sentBack = 0;
        // the ground in sight along each way, strip by strip from the foot of the slope to its horizon
        for (let k = 0; k < 32; k++) {
          let top = 0;
          const a = Math.cos(k * Math.PI / 16), b = Math.sin(k * Math.PI / 16);
          for (let t = texel; t < 5000 * texel; t *= 1.15) {
            const seen = dot(unit(add(add(scale(x, a * t), scale(y, b * t)), scale(up, at(a * t, b * t) - h0 - t * t / (2 * R)))), slope);
            if (seen <= top) continue;
            const strip = (seen * seen - top * top) / 32;
            top = seen;
            const wide = Math.max(texel, t / 24), X = a * t, Y = b * t, tilt = unit(add(up, scale(add(scale(x, (at(X + wide, Y) - at(X, Y)) / wide), scale(y, (at(X, Y + wide) - at(X, Y)) / wide)), -1)));
            const spot = scale(unit(add(scale(foot, R), add(scale(x, X), scale(y, Y)))), R + at(X, Y));
            let clear = 1;
            for (let t = 2 * wide; t < 64 * wide && clear; t *= 1.2) { const q = add(spot, scale(sun, t)); if (len(q) - R < heightM(unit(q), wide)) clear = 0; }
            sentBack += strip * clear * Math.max(0, dot(tilt, sun));
          }
          open -= top * top / 32;
        }
        returned += sentBack; returnApart += Math.abs(sentBack - told1);
        apart += Math.abs(open - told % 2);
        hidden += 1 - open;
        if (lit !== seen) { const k = level + (lit ? ' falsely dark' : ' falsely lit'); wrong[k] = (wrong[k] ?? 0) + 1; }
      }
      for (let t = 2; t < .98 * away; t *= 1.01) if (altitude(t, Math.max(texel, 2 * t / focal)) < -3 * texel - 4 * t / focal) { passed++; break; }
    }
    console.log({ raised, flat, triangles: count, holes, off, strayed, passed, ground, steps: steps / (W * H), dark: dark / near, agree: agree / near, apart: apart / near, hidden: hidden / near, returned: returned / near, returnApart: returnApart / near, wrong });
    return { holes, off, strayed, flat, passed, ground, dark: dark / near, agree: agree / near, apart: apart / near, hidden: hidden / near, returned: returned / near, returnApart: returnApart / near };
  }
  const shell = draw();
  if (!raised) {
    expect(shell.off + shell.passed + shell.holes, 'without its shell some ground is missed').toBeGreaterThan(0);
    return;
  }
  expect(shell.ground).toBeGreaterThan(W * H / 3);
  expect(shell).toMatchObject({ holes: 0, passed: 0, flat: 0 });
  expect(shell.dark, 'the low sun leaves some ground dark').toBeGreaterThan(.1);
  // the ray to compare with knows the heights of the page alone, and a coarse page beside finer ones lies in the shade of ridges that it has not
  expect(shell.agree, 'a shadow falls where a ray to the sun meets the ground, on any page').toBeGreaterThan(late ? .9 : .96);
  expect(shell.hidden, 'hollows see less sky').toBeGreaterThan(.04);
  expect(shell.apart, 'eight directions against thirty-two').toBeLessThan(.007);
  expect(shell.returned, 'lit ground sends light back into hollows').toBeGreaterThan(.01);
  expect(shell.returnApart, 'eight directions against thirty-two').toBeLessThan(late ? .007 : .004);
  expect(shell.off).toBeLessThan(shell.ground / 200);
  expect(shell.strayed, 'ground of a page, its outer quarter aside, that is not the land itself').toBe(0);
}, 240000);
