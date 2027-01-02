import { expect, it } from 'vitest';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { STORE } from '../../../../../src/core/math/geometry/cube';
import { positionAt, childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { ball, grid, ring } from '../../../../../src/engine/render/debug-picture/surface/sphere';
import { cellColour, flatCells, flatGround, levelColour } from '../../../../../src/engine/render/debug-picture/cells';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import type { GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import { FlatGround, patchMesh } from '../../../../../src/session/things/ground';
import { stopWork, supplyWorkers, work } from '../../../../../src/engine/run/jobs/index';
import type { CrewCall } from '../../../../../src/engine/run/jobs/crew';
import { pageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import { FlatScene, SCREEN, Shape } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView, NEAR_M } from '../../../../../src/engine/render/debug-picture/view';
import { flat as code } from '../../../../../src/engine/render/debug-picture/code';
import { GLYPHS } from '../../../../../src/engine/render/glyphs/dots';
import { FlatPen } from '../../../../../src/ui/drawing/pen';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';

const camera: CameraState = { ...defaultCamera(1512, 945), mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [0, 0, 0] };
const frames = flightFrames(1);
const body = childFrame(frames.scene, { kind: 'body', id: 'body', unitPc: PC_PER_KM / 1000 });
const white = 0xffffffff;

it('packs addressed marks, line endpoints, indexed triangles and bitmap letters to the shader layout', () => {
  const scene = new FlatScene(GLYPHS);
  const frame = scene.space(frames.scene);
  scene.at(positionAt(universeFrame(), [12.5, 42, -7], [300, 0, 0]), 0xff0000ff, 4, 2, Shape.cross);
  scene.line(frame, [1, 2, 3], [4, 5, 6], white);
  scene.mesh(frame, [10, 11, 12, 20, 21, 22, 30, 31, 32], [1, 2, 0], white);
  scene.text(SCREEN, [0, 0, 0], 'A', white, 20, 10, 2);
  expect(scene.spaces[1]!.cell).toEqual([300, 0, 0]);
  expect([...scene.marks.words.slice(0, 12)]).toEqual([0x41480000, 0x42280000, 0xc0e00000, 0xff0000ff,
    0, 0, 0, 1, 0x40800000, 0x40000000, 3, 0]);
  expect([...scene.lines.words.slice(0, 8)]).toEqual([0x3f800000, 0x40000000, 0x40400000, white, 0, 0, 0, 0]);
  expect([...scene.lines.floats.slice(8, 11)]).toEqual([4, 5, 6]);
  expect([0, 8, 16].map(i => scene.patches.floats[i])).toEqual([20, 30, 10]);
  expect([...scene.letters.words.slice(7, 16)]).toEqual([SCREEN, 0x41a00000, 0x41200000, 0x40000000, 0x705, 0x1f11110e, 0x111111, 0, 0]);
  const shader = new WgslReflect(code);
  expect(shader.entry.compute).toHaveLength(0);
  expect(shader.structs.slice(0, 4).map(s => s.size)).toEqual([96, 32, 48, 64]);
  expect(shader.entry.vertex.map(v => v.name)).toEqual(['solidVertex', 'markVertex', 'letterVertex']);
});

function clip(scene: FlatScene, cam = camera) {
  const view = new FlatView();
  view.update(cam, frames, scene.spaces);
  const probe = code.replace('override nearM: f32;', 'const nearM = ' + NEAR_M + ';') + `
    @group(1) @binding(0) var<storage,read_write> result: array<vec4f>;
    @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
      result[id.x] = clip(vertices[id.x]);
    }`;
  const output = new Float32Array(scene.lines.count * 4);
  new WgslExec(new WgslParser().parse(probe)).dispatchWorkgroups('probe', scene.lines.count,
    { 0: [view.rows.floats, scene.lines.floats], 1: [output] });
  return output;
}

it('keeps placement pins in front of ground and behind screen labels at their true projected positions', () => {
  const scene = new FlatScene(), frame = scene.space(body), view = new FlatView();
  for (const shape of [Shape.diamond, Shape.pin])
    scene.mark(frame, .3, .2, -2, white, 4, 2, shape);
  view.update(camera, frames, scene.spaces);
  const probe = code.replace('override nearM: f32;', 'const nearM = ' + NEAR_M + ';') + `
    @group(1) @binding(0) var<storage,read_write> result: array<vec4f>;
    @compute @workgroup_size(1) fn probe(@builtin(global_invocation_id) id: vec3u) {
      result[id.x] = markPosition(marks[id.x]);
    }`;
  const output = new Float32Array(8);
  new WgslExec(new WgslParser().parse(probe)).dispatchWorkgroups('probe', 2,
    { 0: [view.rows.floats, scene.lines.floats, scene.marks.floats], 1: [output] });
  expect(output.slice(4,6)).toEqual(output.slice(0,2));
  expect(output[7]).toBe(output[3]);
  expect(output[6]).toBeGreaterThan(output[2]!);
  expect(output[6]).toBeLessThan(output[7]!);
});

it('straddles the hardware near plane before perspective division and gives the nearer surface greater depth', () => {
  const scene = new FlatScene(), frame = scene.space(body);
  scene.line(frame, [0, 0, 1], [0, 0, -2], white);
  scene.line(frame, [0, 0, -.001], [0, 0, -300e6 * 1000 / PC_PER_KM], white);
  const output = clip(scene);
  const w = (i: number) => output[i * 4 + 3]!, z = (i: number) => output[i * 4 + 2]!;
  expect(w(0)).toBe(-1);
  expect(w(1)).toBe(2);
  const t = (z(0) - w(0)) / (w(1) - w(0));
  expect(1 - 3 * t).toBeCloseTo(-.001, 7);
  expect(z(2) / w(2)).toBe(1);
  expect(z(1) / w(1)).toBeGreaterThan(z(3) / w(3));
  expect(z(3) / w(3)).toBeGreaterThan(0);
});

it('keeps millimetres in a local frame at a distant cell and subtracts the low part of the eye', () => {
  const far = childFrame(universeFrame(), { id: 'far', kind: 'body', cell: [300, 0, 0], unitPc: body.unitPc });
  const cam = { ...camera, place: { flyPos: camera.flyPos!, at: positionAt(far, [0, 0, 6000000.001]) } };
  const scene = new FlatScene();
  scene.line(scene.space(far), [0, 0, 6000000], [0, 0, 5999999.999], white);
  const output = clip(scene, cam);
  expect(output[3]).toBeCloseTo(.001, 7);
  expect(output[7]).toBeCloseTo(.002, 7);
});

it('sends only changed rows across the worker boundary, including a shorter draw with no replacement bytes', () => {
  const source = new FlatScene(), target = new FlatScene();
  function send(a: number, b: number, count = 5) {
    source.clear();
    for (let i = 0; i < count; i++) source.mark(0, i, i === 1 ? a : i === 4 ? b : 0, 0, white, 2);
    const edit = source.marks.take();
    if (edit) target.marks.apply(edit);
    expect(target.marks.count).toBe(count);
    expect(target.marks.words.slice(0, count * 12)).toEqual(source.marks.words.slice(0, count * 12));
    return edit;
  }
  expect(send(0, 0)!.data.byteLength).toBe(240);
  expect(send(0, 0)).toBeUndefined();
  expect([...send(3, 2)!.spans]).toEqual([12, 24, 48, 60]);
  expect(send(3, 2, 2)!.data.length).toBe(0);
  expect(send(3, 2)!.data.length).toBe(0);
});

it('draws the outer box by itself, fine cells before coarse, and what is empty or a parent quietly', () => {
  const place = sceneFrame(1), out = new FlatScene(GLYPHS), at = [0, 0, 0] as [number, number, number];
  const cell = (level: number, edge: number, holds?: 'cells' | 'nothing') => ({ level, lo: at, edge, owner: 0, missing: false, place, holds });
  flatCells(out, out.space(place), [cell(0, 2, 'cells'), cell(1, 1), cell(2, .5), cell(3, .25, 'nothing')], false, 1, [{ place, low: [0, 0, 0], high: [2, 2, 2] }]);
  const colours = Array.from({ length: out.lines.count / 2 }, (_, i) => out.lines.words[16 * i + 3]!), seen = [...new Set(colours)];
  expect(colours.filter(c => c === 0xffffffff)).toHaveLength(12);
  expect(seen.map(c => c & 0xffffff)).toEqual([0xffffff, ...[2, 1, 3].map(l => cellColour(l) & 0xffffff)]);
  const [, fine, coarse, empty] = seen.map(c => c >>> 24) as [number, number, number, number];
  expect(fine).toBeGreaterThan(coarse); expect(coarse).toBeGreaterThan(empty);
  const words = out.letters.count, end = out.lettersEnd(0); expect(words).toBeGreaterThan(0); expect(end).toBeGreaterThan(100);
  flatGround(out, end, 90); expect(out.patches.count).toBe(6); expect(out.patches.words[7]).toBe(SCREEN);
});

it('shares cell edges, writes a level key and adds faces only with fill on', () => {
  const out = new FlatScene(GLYPHS);
  const cells = [0, 1].map(x => ({ level: 1, lo: [x, 0, 0] as [number, number, number], edge: 1, owner: 0, missing: false }));
  flatCells(out, 0, cells, false);
  expect(out.lines.count).toBe(40);
  expect(out.letters.count).toBe('Level12cells'.length);
  expect(out.letters.words[7]).toBe(SCREEN);
  expect(out.patches.count).toBe(0);
  out.clear();
  flatCells(out, 0, cells, true);
  expect(out.patches.count).toBe(72);
  const other = new FlatScene(GLYPHS);
  flatCells(other, 0, cells.map(c => ({ ...c, level: 2, edge: .5 })), false);
  expect(other.lines.words[3]).toBe(cellColour(2));
  expect(new Set(Array.from({ length: 13 }, (_, i) => cellColour(i - 2))).size).toBe(13);
  expect(levelColour(1, 1, 2) & 255).toBeGreaterThan(230);
  expect((levelColour(2, 1, 2) >> 16) & 255).toBeGreaterThan(230);
});

it('uses the height samples and the actual ball and ring radii', () => {
  const out = new FlatScene();
  const height = new Float32Array(2 * STORE * STORE);
  height[2 * (STORE + 1)] = -4;
  const patch = patchMesh(100, { ball: 0, face: 0, level: 0, i: 0, j: 0 }, { height, midM: 10 });
  expect(Math.hypot(...patch[0]!)).toBeCloseTo(106);
  expect(Math.hypot(...patch[1]!)).toBeCloseTo(110);
  ball(out, 0, [0, 0, 0], 13, white, 2);
  expect(Math.hypot(...out.patches.floats.slice(0, 3))).toBeCloseTo(13);
  out.clear();
  ring(out, 0, 3, 7, 16);
  expect(out.patches.floats[0]).toBe(3);
  expect(out.patches.floats[8]).toBe(7);
  expect(out.patches.count).toBe(96);
  out.clear();
  ring(out, 0, 3, 7, 16, [1, 0, 0]);
  for (let i = 0; i < out.patches.count; i++) expect(out.patches.floats[i * 8]).toBeCloseTo(0);
});

it('never waits for missing pages, asks once and uses each reply until the ground is complete', () => {
  const replies: Parameters<PageMaker['ask']>[1][] = [];
  let awake = 0;
  const ground = new FlatGround({ seed: 1, gravity: 3, oldestGyr: 4 }, 1000000, () => awake++, {
    ask: (_, reply) => { replies.push(reply); }, stop() {},
  });
  const out = new FlatScene();
  const view: GroundView = { eye: [0, 0, 100000], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], widthPx: 100, heightPx: 100, focalPx: 100 };
  ground.draw(out, 0, view);
  ground.draw(out, 0, view);
  expect(replies).toHaveLength(6);
  expect(ground.late).toBe(6);
  expect(out.patches.count).toBe(2 * 6 * 32 * 3);
  out.clear();
  const page = { height: new Float32Array(2 * STORE * STORE), midM: 0, lowM: 0, highM: 0 } as Parameters<typeof replies[number]>[0];
  replies.pop()!(page, 0);
  expect(awake).toBe(1);
  ground.draw(out, 0, view);
  expect(ground.count).toBe(1);
  expect(ground.late).toBe(5);
  for (const reply of replies) reply(page, 0);
  out.clear();
  ground.draw(out, 0, view);
  expect(ground.count).toBe(6);
  expect(ground.late).toBe(0);
  // a page with heights of its own is drawn from the shell round it, which has four sides of four squares
  const surfaceVertices = 6 * 32 * 3, sideVertices = 6 * 4 * 4 * 2 * 3;
  expect(out.patches.count).toBe(surfaceVertices + sideVertices);
  ground.close();
});

it('asks the shared planet queue for bare ground and reuses its pages', async () => {
  const calls: CrewCall[] = [];
  const page = { height: new Float32Array(2 * STORE * STORE), midM: 0, lowM: 0, highM: 0 };
  supplyWorkers(() => {
    const hand = { onmessage(_: unknown) {}, terminate() {}, postMessage(call: CrewCall) {
      calls.push(call);
      hand.onmessage({ data: { id: call.id, made: { page, ms: 0 } } });
    } };
    return hand;
  });
  try {
    const view: GroundView = { eye: [0, 0, 100000], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], widthPx: 100, heightPx: 100, focalPx: 100 };
    for (let visit = 0; visit < 2; visit++) {
      const ground = new FlatGround({ seed: 1, gravity: 3, oldestGyr: 4 }, 1000000, () => {}, pageMaker());
      const out = new FlatScene();
      ground.draw(out, 0, view);
      await new Promise(r => setImmediate(r));
      ground.draw(out, 0, view);
      expect(ground.faults).toEqual([]);
      expect(ground.count).toBe(6);
      ground.close();
    }
    expect(work().count.made).toBe(6);
    expect(calls.map(c => [c.source, c.job])).toEqual(Array(6).fill(['planet', 'page']));
  } finally { stopWork(); }
});

it('fits the requested scene and times packing 200000 moving marks in reserved storage', () => {
  const out = new FlatScene();
  out.marks.reserve(200000);
  const before = out.marks.words;
  const times = [];
  for (let pass = 0; pass < 9; pass++) {
    out.marks.clear();
    const start = performance.now();
    for (let i = 0; i < 200000; i++) out.mark(0, i, -i, pass, white, 2);
    if (pass >= 2) times.push(performance.now() - start);
    expect(out.marks.take()!.data.byteLength).toBe(9600000);
  }
  console.log('Median CPU pack of 200000 marks in ms', times.sort((a, b) => a - b)[3]);
  expect(out.marks.words).toBe(before);
  const patch = patchMesh(100, { ball: 0, face: 0, level: 0, i: 0, j: 0 }, { height: new Float32Array(2 * STORE * STORE), midM: 0 });
  for (let i = 0; i < 100000; i++) out.line(0, patch[0]!, patch[1]!, white);
  for (let i = 0; i < 2000; i++) grid(out, 0, patch, 4, white);
  expect(out.lines.count).toBe(200000);
  expect(out.patches.count).toBe(192000);
  expect(out.marks.count).toBe(200000);
});

it('lays boxes over lines and lines over the ground on the picture\'s own plane, all before what is far', () => {
  const out = new FlatScene(GLYPHS), pen = new FlatPen(out, 100, 50, 2);
  pen.ground(white);
  pen.line(10, 5, 20, 5, white);
  pen.rect(0, 0, 100, 50, white);
  const [ground, box] = [0, 6].map(i => out.patches.floats[8 * i + 2]!);
  const planes = new FlatScene();
  for (const z of [ground!, out.lines.floats[2]!, box!]) planes.line(SCREEN, [200, 100, z], [200, 100, z], white);
  const depth = clip(planes).filter((_, i) => i % 8 === 2);
  expect(depth[0]).toBe(0);
  expect(depth[1]).toBeGreaterThan(depth[0]!);
  expect(depth[2]).toBeGreaterThan(depth[1]!);
  expect([...out.lines.floats.slice(0, 2)]).toEqual([20, 10]);
  const key = new FlatScene(GLYPHS);
  key.text(SCREEN, [0, 0, 0], 'Level 1', white, 12, 12, 2);
  flatGround(key, 200, 40);
  const words = [key.patches.floats[2]!, key.letters.floats[2]!];
  expect(words).toEqual([box, box]);
  pen.text('Čá’', 1, 1, white);
  expect(out.letters.count).toBe(3);
});
