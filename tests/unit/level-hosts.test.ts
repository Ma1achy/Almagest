import { describe, expect, it } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import { BALL_FLOATS, BallRows, type BodyFrame } from '../../src/engine/body/frame';
import { segment } from '../../src/engine/level';
import { Detail } from '../../src/engine/surface/draws';
import { choose } from '../../src/kinds/planet/land/choose';
import type { GroundView } from '../../src/kinds/planet/land/ask';
import { groundMarks, patches } from '../../src/kinds/planet/land/levels';
import { PageTable } from '../../src/kinds/planet/land/table';
import { bodyMarks, sphereLevel } from '../../src/session/body-levels';
import { levelView } from '../../src/session/level-views';
import { ACROSS, FINE, RingLayer, RingRows, RingsRows, TiltRows, WINDOW } from '../../src/kinds/ring/ring';
import { LAYER_TEXELS } from '../../src/engine/body/tables';
import { NET } from '../../src/kinds/planet/living/stream';
import { starMarks, volumeMarks } from '../../src/session/space-levels';
import { SOURCE_FLOATS as stride, Word } from '../../src/makers/galaxy/types';
import { behind } from '../../src/engine/level-depth';
import { FlatScene } from '../../src/engine/flat-scene';
import { GLYPHS } from '../../src/ui/dots';
import { covered, paintLevels } from '../../src/ui/level-picture';
import type { LevelFrame } from '../../src/session/level-views';

const screen = { width: 800, height: 480, focal: 400 };
function painted(frame: LevelFrame) {
  const out = new FlatScene(GLYPHS);
  paintLevels(out, frame);
  return { lines: out.lines.count / 2, letters: out.letters.count, boxes: out.patches.count / 6, colours: new Set([...out.lines.words].filter((_, i) => i % 8 === 3 && i < 8 * out.lines.count)).size };
}

describe('level views of the hosts', () => {
  it('keeps the error used by the draw before easing the budget for the next one', () => {
    const detail = new Detail();
    detail.allowed = 4;
    detail.of(() => []);
    expect(detail.used).toBe(4);
    expect(detail.allowed).toBeLessThan(4);
  });
  it('shows the resident parent of a missing page until the four children are shown', () => {
    const table = new PageTable(8), root = { face: 0, ball: 0, level: 0, i: 0, j: 0 };
    const slot = table.take(root, 1, true);
    const names = [0,1,2,3].map(i => ({ ...root, level: 1, i: i % 2, j: i >> 1 }));
    const reads = () => [root, ...names].map(name => ({ name, slot: table.find(name), when: 0 }));
    expect([...patches(table, reads())]).toEqual([[slot, true]]);
    for (const name of names) table.take(name, 2, true);
    expect(patches(table, reads()).size).toBe(4);
    expect(patches(table, reads()).has(slot)).toBe(false);
  });
  it('uses the body trace thresholds, separates moons and hides labels behind nearer bodies', () => {
    const balls = new Float32Array(BALL_FLOATS * 4), order = [1, 5, 50, 50].map((radiusM,i) => ({
      id: 'body ' + i, radiusM, albedo: i === 3 ? undefined : .4, moon: i === 0, land: i === 2 ? {} : undefined }));
    const f = { ...screen, balls, order, eyeKm: [[0,0,-4], [.5,0,-1], [0,0,-1], [-.5,0,-1]] } as unknown as BodyFrame;
    expect(sphereLevel(f,2)?.answer.why).toBe('not ready');
    balls[BALL_FLOATS * 2 + BallRows.float('albedo') + 3] = 1;
    const read = (name: string) => bodyMarks(levelView(name), f, { life: null, drawn: [], airRow: 2, airNow: new Float32Array([2,1]) } as never);
    const { marks, covers } = read('planets');
    expect(marks.map(m => m.answer.form)).toEqual(['ball', 'ground']);
    expect(read('stars').marks[0]?.answer.form).toBe('disc');
    expect(read('air').marks[0]?.answer.samples).toBe(24);
    const moon = read('moons').marks[0]!;
    expect(moon.answer.form).toBe('point');
    expect(covered(moon, covers)).toBe(true);
    expect(covered(marks[1]!, covers)).toBe(false);
    const frame = { ...screen, marks: [moon], covers, name: 'moons' as const };
    expect(painted(frame)).toEqual(painted({ ...frame, marks: [{ ...moon, label: undefined }] }));
  });
  it('clips at the sides and uses the volume probe at each sample', () => {
    expect(segment(screen, [-2,0,-1], [2,0,-1])).toEqual([[{ x: 0, y: 240 }, { x: 800, y: 240 }]]);
    const camera = defaultCamera(screen.width, screen.height);
    const marks = volumeMarks({ getDebugOctree: () => ({ nodes: [], rootLevel: 0 }),
      probeOctree: (_, d) => ({ distance: 2, contentLevel: d[0] < 0 ? 1 : 2, footprintLevel: 2, rootLevel: 0 }) }, camera, 1, true, 3);
    expect(marks.length).toBeGreaterThan(1);
    for (const m of marks) expect(m.answer.why).toBe(m.answer.level < 2 ? 'budget' : 'size');
    expect(painted({ ...screen, name: 'march', marks, covers: [] }).letters).toBeGreaterThan(20);
  });
  it('draws the held and missing nodes returned by the volume host relative to its root', () => {
    const camera = { ...defaultCamera(800, 480), mode: 'fly' as const, flyPos: [0,0,0] as [number,number,number],
      flyQuat: [0,0,0,1] as [number,number,number,number] };
    const marks = volumeMarks({ getDebugOctree: channel => ({ rootLevel: 4,
      nodes: [{ lo: [-1,-1,-10], edge: 2, level: 6, missing: channel === 'dust' }] }), probeOctree: () => null }, camera, 1, false, 8);
    expect(marks.map(m => [m.answer.what, m.answer.why, m.answer.level, m.answer.levels, m.lines?.length]))
      .toEqual([['dust','not ready',2,5,12], ['gas','size',2,5,12]]);
  });
  it('draws what the ground asked for even after the next budget trial', () => {
    const table = new PageTable(512);
    const heights = { low: new Float32Array(table.capacity), high: new Float32Array(table.capacity) };
    const v: GroundView = { eye: [0, 0, 1100], axes: [[1,0,0],[0,1,0],[0,0,1]], widthPx: 960, heightPx: 600, focalPx: 480 };
    const pick = () => choose(table, heights, 0, 1000, [v], 1.5, table.capacity);
    let missing = pick().filter(r => r.slot < 0);
    while (missing.length) {
      for (const r of missing) expect(table.take(r.name, 1, true)).toBeGreaterThanOrEqual(0);
      missing = pick().filter(r => r.slot < 0);
    }
    choose(table, heights, 0, 1000, [v], 4, Infinity);
    const grounds = [{ before: { ...v }, row: 0, faces: 6, sphere: { id: 'ground', radiusM: 1e6 } }];
    const marks = groundMarks({ table, grounds, tiles: { height: {}, share: {}, cover: {}, state: {} } } as never);
    expect(marks.length).toBeGreaterThan(4);
    expect(marks.every(m => m.answer.level > 0)).toBe(true);
    expect(marks.every(m => m.answer.allowedPx === 1.5 && m.answer.why === 'budget')).toBe(true);
    const ground = painted({ width: v.widthPx, height: v.heightPx, name: 'ground', marks, covers: [] });
    expect(ground.lines).toBe(marks.reduce((n, m) => n + m.lines!.length, 0));
    expect(ground.colours).toBe(new Set(marks.map(m => m.answer.level)).size);
  });
  it('counts both the list and the uploaded field at the same pixel but skips unused capacity', () => {
    const camera = { ...defaultCamera(800, 480), mode: 'fly' as const, flyPos: [0,0,0] as [number,number,number],
      flyQuat: [0,0,0,1] as [number,number,number,number] };
    const obsF32 = new Float32Array(72), list = new Float32Array(2 * stride);
    list[Word.pos + 2] = list[stride + Word.pos + 2] = -1;
    obsF32[50] = .1;
    const scene = { obsF32, currentData: {}, listedPoints: () => [{ records: list.slice(), count: 2, weight: (i: number) => 1-i }],
      stellarField: { list, length: 1 } };
    const read = () => starMarks(scene as never, camera, 1).map(m => m.answer.form);
    expect(read()).toEqual(['list']);
    obsF32[71] = .5;
    expect(read()).toEqual(['list', 'field']);
    expect(starMarks(scene as never, camera, 1).map(m => m.answer.bytes)).toEqual([48, 48]);
    obsF32[50] = 2;
    expect(read()).toEqual([]);
  });
  it('tests the whole label against the joined distance plane in km, skipping row padding', () => {
    const depth = { km: Float32Array.of(0,0,0,.001,0,0,.5,.001), stride: 4, width: 3, height: 2 };
    expect(behind(depth, 500, 0, 0, 3, 2)).toBe(false);
    expect(behind(depth, 501, 0, 0, 3, 2)).toBe(true);
    const m = { x: 50, y: 140, depthM: 500, radiusPx: 4, label: 'Behind', answer: {
      what: 'tree', level: 0, levels: 2, why: 'error' as const, errorPx: 1, bytes: 10 } };
    const plane = { ...screen, stride: screen.width, km: new Float32Array(screen.width * screen.height) };
    const frame = { ...screen, name: 'tree' as const, marks: [m], covers: [], depth: plane };
    const unlabelled = painted({ ...frame, marks: [{ ...m, label: undefined }] });
    const visible = () => painted(frame).letters === unlabelled.letters + m.label.length && painted(frame).boxes === unlabelled.boxes + 1;
    expect(visible()).toBe(true);
    for (let y = 126; y < 155; y++) plane.km[y * screen.width + 64] = .45;
    expect(visible()).toBe(false);
  });
  it('clips the actual sheet, fine window and tilted orbits when the planet is off screen', () => {
    const f = { ...screen, balls: new Float32Array(BALL_FLOATS), order: [{ id: 'giant', radiusM: 100, albedo: .3 }],
      eyeKm: [[1.25,0,-1]] } as unknown as BodyFrame;
    expect(sphereLevel(f, 0)).toBeNull();
    const picture = new Float32Array(4 * RingsRows.rows);
    const pole = { x: 0, y: 0, z: 1, ball: 0 }, east = { x: 1, y: 0, z: 0 };
    RingsRows.writeSome({ head: { count: 1, tilted: 1, first: 0 } }, picture);
    RingRows.writeSome({ pole, east: { ...east, kind: 0 }, size: { r0: 2, wide: 2, across: ACROSS[0], thick: 0 },
      near: { r0: 3, wide: .05 }, nearAt: { across: FINE, common: 0, gap: 0 } }, picture, RingsRows.at.list);
    TiltRows.writeSome({ pole, east: { ...east, seed: 1 }, size: { rows: 2, a0: 3, da: .5, first: WINDOW.end * LAYER_TEXELS } },
      picture, RingsRows.at.tilts);
    const tiltData = new Float32Array(24);
    tiltData[2] = tiltData[14] = 1;
    const layer = Object.assign(Object.create(RingLayer.prototype), { picture, tiltData });
    const { marks } = bodyMarks('rings', f, { drawn: [layer] } as never);
    expect(marks.map(m => [m.answer.form, m.answer.samples])).toEqual([['sheet', ACROSS[0]], ['window', FINE], ['tilted', 2]]);
    expect(marks.every(m => m.lines?.length && m.answer.bytes! > 0)).toBe(true);
    expect(marks[1]!.answer.errorPx).toBeLessThan(marks[0]!.answer.errorPx!);
  });
  it('reads cloud rays, gravity waves and river samples from the active living layer', () => {
    const planet = { water: .6, pressure: 101325, warmth: 290, clouds: 'usual' };
    const f = { ...screen, balls: new Float32Array(BALL_FLOATS), order: [{ id: 'world', radiusM: 500, albedo: .2, planet }], eyeKm: [[0,0,-1]] } as unknown as BodyFrame;
    const data = new Uint32Array([0,0,1,1]);
    const waiting = bodyMarks('sea', f, { drawn: [] } as never);
    expect(waiting.marks[0]?.answer).toMatchObject({ form: 'mean', why: 'not ready' });
    const life = { store: { data }, waves: { render: { p: { n: 32, bands: [1,2,3] } }, bytes: 120 },
      clouds: { grade: 'usual', passes: { width: 400, height: 240, bytes: 180 } }, stream: { net: {},
        bound: () => ({ map: { width: 8, height: 8, depthOrArrayLayers: 2, mipLevelCount: 2 }, tab: { size: 64 } }) } };
    const read = (view: string) => bodyMarks(levelView(view), f, { life, airRow: 0, airNow: Float32Array.of(0,1) } as never).marks[0]!.answer;
    expect(read('planets').form).toBe('ball');
    data[1] = 1;
    expect(read('planets').form).toBe('giant');
    data[1] = 0;
    expect(read('air')).toMatchObject({ form: 'near steps', samples: 30 });
    expect(read('clouds')).toMatchObject({ form: 'usual', bytes: 180, why: 'budget' });
    expect(read('clouds').steps).toBeGreaterThan(0);
    expect(read('sea')).toMatchObject({ form: 'waves', samples: 3*32**2 });
    expect(read('water').form).toBe('waves');
    data[3] = 2;
    expect(read('water')).toMatchObject({ form: 'river net', bytes: (64 + 16)*2*8 + 64 + NET**2*8 });
    data[2] = 2;
    expect(read('clouds')).toMatchObject({ form: 'weather', level: 1 });
  });
});
