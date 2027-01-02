import { probeGeometry } from './probe';
import { meterContact } from './meter';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findEarthGlacierPose, findIceChaosPose, findMarsPlainPose, headingAt } from './planet-bridge';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { WORLDS } from '../../../../../src/makers/land/surfaces/worlds';
import { makePage } from '../../../../../src/kinds/land/planet/land/page';
import { groundSamples } from '../../../../../src/kinds/land/planet/land/page/samples';
import { patchMesh } from '../../../../../src/session/things/ground';
import { ageOf } from '../../../../../src/engine/render/matter/surface/ground-rows';
import { scale, sub, add } from '../../../../../src/core/math/vec';
import { expect, it } from 'vitest';
import { drawNative, able } from '../../../helpers/native';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { groundHitSampling } from '../../../../../src/engine/render/matter/surface/shader';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { groundRows } from '../../../../../src/engine/render/matter/surface/ground';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { packSunlight, type LitGround } from '../../../../../src/engine/render/matter/surface/sunlight';
import { GROUND_SIDE, HEADER, RELIEF_AT, RING_AT, ROCK_AT, SOIL_WORDS, soilRows } from '../../../../../src/engine/render/matter/surface/soil';
import { packRock } from '../../../../../src/engine/render/ground/rocks';
import { proofLandformHistories, rockFaceFromHistory } from '../../../../../src/makers/land/terrain/rock-look/records';
import { pageRelief } from '../../../../../src/engine/render/ground/relief';
import { CELLS, STORE, faceOf, levelForCellM, texelM } from '../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';

const entry = `
struct Eye { focalPx: f32 }
var<private> views: array<Eye, 1>;
@group(0) @binding(1) var<storage, read> probe: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> result: array<vec4f>;
fn solidNormal(posM: vec3f, fp: f32) -> vec3f {
  let e = vec2f(0.5, -0.5) * fp;
  let g = e.xyy * groundGap(posM + e.xyy, fp).x + e.yyx * groundGap(posM + e.yyx, fp).x
    + e.yxy * groundGap(posM + e.yxy, fp).x + e.xxx * groundGap(posM + e.xxx, fp).x;
  if (dot(g, g) == 0.0) { return field.normal; }
  return normalize(g);
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = probe[0].xy;
  let uv = (vec2f(id.xy) + 0.5) / size;
  let xy = uv * f32(SOIL_SIDE);
  let ij = vec2u(xy);
  let f = fract(xy);
  let second = f.x + f.y > 1.0;
  var p: SurfaceVertex;
  p.triangle = 2u * (ij.y * u32(SOIL_SIDE) + ij.x) + u32(second);
  let weights = select(vec3f(1.0 - f.x - f.y, f.x, f.y), vec3f(1.0 - f.x, 1.0 - f.y, f.x + f.y - 1.0), second);
  for (var i = 0u; i < 3u; i++) {
    let node = soilNode(0u, p.triangle, i);
    p.low += weights[i] * node.low;
    p.high += weights[i] * node.high;
    p.fields += weights[i] * node.fields;
  }
  p.pageUV = uv;
  let fp = probe[0].z;
  let a = probe[2u + nodeIndex(0u, p.triangle, 0u)].xyz;
  let b = probe[2u + nodeIndex(0u, p.triangle, 1u)].xyz;
  let c = probe[2u + nodeIndex(0u, p.triangle, 2u)].xyz;
  p.offsetM = a * weights.x + b * weights.y + c * weights.z - (a+b+c)/3.0;
  p.toEyeM = probe[1].xyz;
  let dx = select(b-a,c-a,second);
  let dy = select(c-a,c-b,second);
  let step = fp / max(length(dx), length(dy));
  let n = cross(dx, dy);
  p.uPerM = cross(dy, n) / (dot(n, n) * f32(SOIL_SIDE));
  p.vPerM = cross(n, dx) / (dot(n, n) * f32(SOIL_SIDE));
  let pixel = surfacePixelSizeM(dx * step, dy * step);
  let s = sampleGround(p, pixel, NO_ROW);
  let o = 3u * (id.y * u32(size.x) + id.x);
  result[o] = vec4f(s.direct + s.scattered + s.glow, f32(contactPoint.steps));
  result[o+1u] = vec4f(contactPoint.normal, contactPoint.offsetM + pagePlace.movedM);
  result[o+2u] = vec4f(f32(contactPoint.found), contactPoint.stoneM, 0, 0);
  if (probe[0].w > 0.0 && contactPoint.steps > 0u && (probe[0].w == 1.0 || size.x <= 6.0 || (id.x % 2u == 0u && id.y % 2u == 0u))) {
    result[o+2u] = vec4f(0);
    if (field.reachM == 0.0) {
      let row = pages[0].relief - 1u;
      let normal = inBasis(pagePlace.basis, pages[0].facets[p.triangle].normal);
      let way = inBasis(pagePlace.basis, -normalize(p.toEyeM));
      let along = vec2f(dot(pagePlace.du, way.xy), dot(pagePlace.dv, way.xy));
      let plane = pagePlane(row, p.triangle, uv * RELIEF_CELLS);
      let fall = dot(way, normal) / normal.z;
      var t = min(0.0, (reliefPages[row].bounds.y + 1.0) / fall);
      for (var k = 0u; k < 262144u; k++) {
        let at = uv * RELIEF_CELLS + along * t;
        if (all(at >= vec2f(0.0)) && all(at <= vec2f(RELIEF_CELLS)) && fall * t <= pageHeightM(row, at) - plane.z - dot(plane.xy, along * t)) {
          result[o+2u] = vec4f(pagePlace.normal, t);
          break;
        }
        t += probe[0].w * fp / 64.0;
      }
      return;
    }
    let d = groundDirection;
    var t = coneStartM(d, fp, length(p.toEyeM)) + pagePlace.movedM;
    let d0 = d;
    for (var k = 0u; k < 32768u; k++) {
      let pos = field.baseM + d0 * (t - pagePlace.movedM);
      if (groundGap(pos, fp).x <= 0.0) {
        result[o+2u] = vec4f(groundBasis * solidNormal(pos, fp), t);
        break;
      }
      t += probe[0].w * fp / 64.0;
    }
  }
}`;

const trace = reachableShader(groundHitSampling(materialFrame(), false) + entry);
const sizeM = 64;
const radiusM = 1e6;
const pointsM = Array.from({ length: (GROUND_SIDE + 1) ** 2 }, (_, i): Vec3 =>
  [i % (GROUND_SIDE + 1) * sizeM / GROUND_SIDE, Math.floor(i / (GROUND_SIDE + 1)) * sizeM / GROUND_SIDE, radiusM]);
const disc = { id: 'sun', positionM: [radiusM, 0, 2 * radiusM] as Vec3, radiusM: 1000 };
const table = new MatterTable();
const names = ['basalt'];
const group: LitGround = { batch: { address: '', frame: 0, names, firstPage: 0, pages: 1, vertices: 96, ranges: [] }, index: 0, age: .5,
  rows: groundRows(names, { seed: 1, gravity: 10, ageGyr: 1, rainMm: 0, air: false }),
  sky: { radiusM, scaleM: 0, angles: 0, lamps: [{ disc, fluxNmgy: [1,1,1], air: new Float32Array() }], occluders: [disc] } };
const light = packSunlight([group], 1, { exposure: 1 }, Object.assign((row: Parameters<MatterTable['add']>[0]) => table.add(row), { inspect() {} }));
const other = new Uint32Array(1);
const pages = new Uint32Array(SOIL_WORDS);
pages.fill(0xffffffff, 8, RING_AT + 9);
pages.set(soilRows({ tile: { face: 4, level: 0, i: 0, j: 0 }, radiusM, names, pointsM, shares: new Float32Array(pointsM.length).fill(1) }, new Float32Array(pointsM.length * 4)), HEADER);
pages[RELIEF_AT] = 1;
new Float32Array(pages.buffer)[RELIEF_AT+1] = 1;
const height = new Float32Array(2 * STORE * STORE);
for (let y = 0; y <= CELLS; y++) for (let x = 0; x <= CELLS; x++)
  height[2 * ((y + 1) * STORE + x + 1)] = Math.sin(x * Math.PI / 8) * Math.sin(y * Math.PI / 8);
const relief = pageRelief({ height }, GROUND_SIDE, 1);

function draw(fp: number, side: number, reference: boolean | number, data = relief, rows = pages, mesh = pointsM, eye = [-10, 0, 40]) {
  const probe = new Float32Array([side, side, fp, Number(reference), ...eye, 0, ...mesh.flatMap(p => [...sub(p, mesh[0]!), 0])]);
  return drawNative(trace, [table.words(visibleBands), probe, other, other, other, other, other, other, rows, light, data,
    new Float32Array(12 * side ** 2)], [side, side], 2);
}

it.runIf(able)('finds both signs of relief across block boundaries and agrees with a 1/64 pixel step', () => {
  const fp = .125;
  const data = draw(fp, 24, true);
  let depthM = 0, normal = 0, steps = 0, maxSteps = 0;
  for (let i = 0; i < data.length; i += 12) {
    const n = data[i+3]!;
    expect(n).toBeGreaterThan(0);
    steps += n;
    maxSteps = Math.max(maxSteps, n);
    depthM = Math.max(depthM, Math.abs(data[i+7]! - data[i+11]!));
    normal = Math.max(normal, Math.hypot(...[0,1,2].map(k => data[i+4+k]! - data[i+8+k]!)));
  }
  console.log({ depthM, normal, steps: steps / (data.length / 12), maxSteps });
  expect(depthM).toBeLessThan(fp / 8);
  expect(normal).toBeLessThan(.02);
}, 120000);

it.runIf(able)('keeps the shape of the page however slantwise and wide the pixel, and the bare facet where the page is level', () => {
  const boundary = sizeM / GROUND_SIDE;
  const level = pageRelief({ height: new Float32Array(height.length) }, GROUND_SIDE, 1);
  const flat = draw(boundary, 12, false, level), wide = draw(boundary, 12, false), narrow = draw(1, 12, false);
  let bent = 0;
  for (let i = 0; i < flat.length; i += 12) {
    expect(Math.abs(flat[i + 7]!)).toBeLessThan(1e-4);
    expect([...flat.slice(i + 4, i + 7)].map(x => +x.toFixed(4))).toEqual([0, 0, 1]);
    for (let k = 4; k < 8; k++) expect(wide[i + k]).toBeCloseTo(narrow[i + k]!, 4);
    bent = Math.max(bent, Math.hypot(wide[i + 4]!, wide[i + 5]!));
  }
  expect(bent).toBeGreaterThan(.1);
}, 120000);

for (const [made, poseAt] of [['ice', findIceChaosPose], ['mars', findMarsPlainPose], ['earth', findEarthGlacierPose]] as const) {
  it.runIf(able && (made !== 'earth' || !!process.env.CHECK_GLACIER))('checks the traced maker page against fine steps and the unshifted table on ' + made, () => {
    const pose = poseAt(), { seed, g, age, R, star } = WORLDS[made];
    const land = { made, seed, gravity: g, oldestGyr: age };
    const { face, u, v } = faceOf(pose.anchor);
    const level = levelForCellM(R, 1);
    const tile = { face, level, i: Math.floor((u + 1) * 2 ** (level - 1)), j: Math.floor((v + 1) * 2 ** (level - 1)) };
    const page = makePage(world(land, R), face, level, tile.i, tile.j);
    const points = patchMesh(R, tile, page);
    const samples = groundSamples(land, R, tile, page, points);
    if (page.soils) {
      console.log('shared recipes', samples.names, [...samples.shares.slice(0, samples.names.length)]);
      for (let i = 0; i < points.length; i++) {
        const first = i * samples.names.length;
        expect(samples.shares.slice(first, first + samples.names.length).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      }
    }
    const soil = pages.slice();
    soil.set(samples.rows!, HEADER);
    soil[RELIEF_AT] = 1;
    new Float32Array(soil.buffer)[RELIEF_AT + 1] = 1;
    const site = { seed, gravity: g, ageGyr: age, rainMm: 0, air: false };
    const matter = new MatterTable();
    const sun = headingAt(pose.anchor, pose.sunAzDeg, pose.sunElDeg);
    const lamp = { id: 'sun', positionM: add(points[12]!, scale(sun, R)), radiusM: R * Math.sin(star.radius) };
    const rays = packSunlight([{ ...group, batch: { ...group.batch, names: samples.names }, rows: groundRows(samples.names, site), age: ageOf(site),
      sky: { ...group.sky, radiusM: R, occluders: [lamp], lamps: [{ ...group.sky.lamps[0]!, disc: lamp }] } }], 1,
      { exposure: 1 }, Object.assign((row: Parameters<MatterTable['add']>[0]) => matter.add(row), { inspect() {} }));
    const fp = texelM(R, level) / 5;
    function render(width: number, height: number, walk: boolean, code = trace) {
      const probe = new Float32Array([width, height, fp, Number(walk), ...scale(pose.anchor, 100), 0,
        ...points.flatMap(p => [...sub(p, points[12]!), 0])]);
      return drawNative(code, [matter.words(visibleBands), probe, other, other, other, other, other, other, soil, rays, samples.relief!,
        new Float32Array(width * height * 12)], [width, height], 2);
    }
    const actual = render(16, 16, true);
    if (made === 'mars') {
      const taken = new Uint8Array(128 * 128);
      let stones = 0;
      for (const family of ['grains', 'crystal', 'layered']) {
        const hits = render(128, 128, false, probeGeometry(entry, family));
        for (let i = 0; i < taken.length; i++) {
          if (!hits[12 * i]) continue;
          taken[i]!++;
          if (hits[12 * i + 8]! > 0) stones++;
        }
      }
      console.log({ stones, pixels: taken.length });
      expect(taken.every(count => count === 1)).toBe(true);
      expect(stones).toBeGreaterThan(0);
    }
    meterContact(actual, 16, 16, pose.fovDeg);
    const checkFolder = process.env.CHECK_GROUND;
    if (checkFolder) {
      const save = (name: string, code: string) => {
        const samples = render(960, 600, false, code);
        writeFileSync(join(checkFolder, 'CHECK-' + name + '.bin'), samples);
        writeFileSync(join(checkFolder, 'CHECK-' + name + '.rgba'), meterContact(samples, 960, 600, pose.fovDeg));
      };
      save(made, trace);
      if (made === 'ice') save('broken', trace.replace('field.share = pages[page].detailShare * shows(face.spanM, fp);', 'field.share = 0.0;'));
    }
    soil[RELIEF_AT] = 0;
    const flat = render(16, 16, false);
    let depthM = 0, normal = 0, steps = 0, most = 0, colour = 0, traced = 0, missed = 0;
    for (let i = 0; i < actual.length; i += 12) {
      const count = actual[i+3]!;
      if (!count) continue;
      traced++;
      steps += count;
      most = Math.max(most, count);
      if (Math.hypot(...actual.slice(i+8, i+11)) < .5) missed++;
      depthM = Math.max(depthM, Math.abs(actual[i+7]! - actual[i+11]!));
      normal = Math.max(normal, Math.hypot(...[0,1,2].map(k => actual[i+4+k]! - actual[i+8+k]!)));
      for (let c = 0; c < 3; c++) colour += Math.abs(actual[i+c]! - flat[i+c]!);
    }
    console.log({ made, tile, fp, depthM, normal, traced, missed, mean: steps / traced, most, colour: colour / (3 * traced) });
    expect(traced).toBe(256);
    expect(missed).toBe(0);
    expect(depthM).toBeLessThan(fp / 8);
    expect(normal).toBeLessThan(.02);
    expect(Number.isFinite(colour)).toBe(true);
    expect(actual[0]).toBeGreaterThan(0);
  }, 120000);
}

it.runIf(able)('keeps one smooth saddle normal at the coarse diagonal and across the neighbouring cell', () => {
  const saddle = (x: number, y: number) => x * y / 1024;
  const mesh = pointsM.map(([x, y, z]): Vec3 => [x, y, z + saddle(x,y)]);
  const grid = height.slice();
  for (let y = -1; y <= CELLS + 1; y++) for (let x = -1; x <= CELLS + 1; x++)
    grid[2 * ((y + 1) * STORE + x + 1)] = saddle(x, y);
  const rows = pages.slice();
  rows.set(soilRows({ tile: { face: 4, level: 0, i: 0, j: 0 }, radiusM, names, pointsM: mesh,
    shares: new Float32Array(mesh.length).fill(1) }, new Float32Array(mesh.length * 4)), HEADER);
  rows[RELIEF_AT] = 1;
  new Float32Array(rows.buffer)[RELIEF_AT+1] = 1;
  const data = draw(.125, 64, false, pageRelief({ height: grid }, GROUND_SIDE, 1), rows, mesh, [0,0,40]);
  let worst = 0;
  for (let i = 0; i < data.length; i += 12) {
    const x = i / 12 % 64 + .5, y = Math.floor(i / 12 / 64) + .5;
    const slopeX = -data[i+4]! / data[i+6]!, slopeY = -data[i+5]! / data[i+6]!;
    worst = Math.max(worst, Math.hypot(slopeX - y / 1024, slopeY - x / 1024));
  }
  console.log({ worst });
  expect(worst).toBeLessThan(.0001);
});

it.runIf(able)('traces the rock maker’s beds, columns, crags and individual scree stones through surface matter', () => {
  for (const index of [0, 1, 3, 4]) {
    const { id, history } = proofLandformHistories()[index]!;
    const record = rockFaceFromHistory(42, '10/1/2/3/0>4/5/6/0/1>A1', history);
    expect(record.ok).toBe(true);
    if (!record.ok) continue;
    const heap = index === 4;
    const mesh = pointsM.map(([x, y, z]): Vec3 => [x, y, heap ? z : z + 2*x]);
    const rows = pages.slice();
    const fields = new Float32Array(mesh.length * 4);
    if (heap) for (let i = 0; i < mesh.length; i++) fields[4*i + 2] = record.value.scree.totalStoneCover;
    rows.set(soilRows({ tile: { face: 4, level: 0, i: 0, j: 0 }, radiusM, names, pointsM: mesh,
      shares: new Float32Array(mesh.length).fill(1) }, fields), HEADER);
    new Float32Array(rows.buffer).set(packRock(record.value), ROCK_AT);
    const plain = rows.slice();
    plain.fill(0, ROCK_AT, ROCK_AT + packRock(record.value).length);
    const eyes = heap ? [[0,0,40], [-40,0,20]] : [[-40,0,20]];
    for (const eye of eyes) {
      const data = draw(.08, heap ? 24 : 6, false, relief, rows, mesh, eye);
      const fine = draw(.08, heap ? 24 : 6, 4, relief, rows, mesh, eye);
      const unshifted = draw(.08, heap ? 24 : 6, false, relief, plain, mesh, eye);
      let depthM = 0, normal = 0, compared = 0, difference = 0;
      let found = 0, moved = 0, stones = 0, count = 0, most = 0;
      for (let i = 0; i < data.length; i += 12) {
        if ((!heap || (i / 12 % 2 === 0 && Math.floor(i / 288) % 2 === 0)) && Math.hypot(...fine.slice(i+8, i+11)) > .5) {
          compared++;
          depthM = Math.max(depthM, Math.abs(data[i+7]! - fine[i+11]!));
          normal = Math.max(normal, Math.hypot(...[0,1,2].map(k => data[i+4+k]! - fine[i+8+k]!)));
        }
        for (let c = 0; c < 3; c++) difference += Math.abs(data[i+c]! - unshifted[i+c]!);
        found += data[i+8]!;
        moved += Number(Math.abs(data[i+7]!) > .01);
        stones += Number(data[i+9]! > 0);
        count += data[i+3]!;
        most = Math.max(most, data[i+3]!);
      }
      const colour = difference / (3 * found);
      console.log({ id, eye, found, moved, stones, compared, depthM, normal, colour, mean: count / (data.length / 12), most });
      expect(data.every(Number.isFinite)).toBe(true);
      expect(colour).toBeGreaterThan(0);
      expect(found).toBe(data.length / 12);
      expect(compared).toBe(heap ? 144 : 36);
      expect(depthM).toBeLessThan(.08);
      expect(moved).toBeGreaterThan(0);
      if (heap) expect(stones).toBeGreaterThan(0);
    }
  }
}, 120000);

it.runIf(able)('begins a grazing ray over its own page, never at the eye', () => {
  const grid = height.slice();
  // a ridge along one edge of the page leaves its facets with a steep plane and a high envelope
  for (let y = -1; y <= CELLS + 1; y++) for (let x = -1; x <= CELLS + 1; x++)
    grid[2 * ((y + 1) * STORE + x + 1)] = 9 * Math.exp(-(((x - 9) / 5) ** 2)) * (1 + 0.3 * Math.sin(y / 5));
  const mesh = pointsM.map(([x, y, z]): Vec3 => [x, y, z + grid[2 * ((y + 1) * STORE + x + 1)]!]);
  const rows = pages.slice();
  rows.set(soilRows({ tile: { face: 4, level: 0, i: 0, j: 0 }, radiusM, names, pointsM: mesh,
    shares: new Float32Array(mesh.length).fill(1) }, new Float32Array(mesh.length * 4)), HEADER);
  rows[RELIEF_AT] = 1;
  new Float32Array(rows.buffer)[RELIEF_AT + 1] = 1;
  const side = 48;
  let outside = 0, atEye = 0, hits = 0, missed = 0, depthM = 0, steps = 0;
  for (const eye of [[-900, 0, 60], [900, 40, 60], [-60, 700, 45], [-3000, 100, 90]]) {
    const data = draw(.25, side, false, pageRelief({ height: grid }, GROUND_SIDE, 1), rows, mesh, eye);
    const fine = draw(.25, side, 4, pageRelief({ height: grid }, GROUND_SIDE, 1), rows, mesh, eye);
    const away = Math.hypot(...eye);
    for (let i = 0; i < data.length; i += 12) {
      const met = data[i + 8]! > 0, offsetM = data[i + 7]!;
      const x = (i / 12 % side + .5) * sizeM / side, y = (Math.floor(i / 12 / side) + .5) * sizeM / side;
      const over = (t: number, rimM: number) => [x - eye[0]! / away * t, y - eye[1]! / away * t].every(v => v > -rimM && v < sizeM + rimM);
      if (over(fine[i + 11]!, 0) && i / 12 % 2 === 0 && Math.floor(i / 12 / side) % 2 === 0 && Math.hypot(...fine.slice(i + 8, i + 11)) > .5) {
        if (!met) missed++;
        else depthM = Math.max(depthM, Math.abs(offsetM - fine[i + 11]!));
      }
      steps = Math.max(steps, data[i + 3]!);
      if (!met) continue;
      hits++;
      if (away + offsetM < 1) atEye++;
      if (!over(offsetM, 1)) outside++;
    }
  }
  console.log({ hits, outside, atEye, missed, depthM, steps });
  expect(missed).toBe(0);
  expect(hits).toBeGreaterThan(1000);
  expect(atEye).toBe(0);
  expect(outside).toBe(0);
}, 120000);
