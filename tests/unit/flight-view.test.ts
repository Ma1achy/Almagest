import { describe, expect, it } from 'vitest';
import { cameraEye } from '../../src/core/camera';
import { GroundPatches } from '../../src/photometric/body/land/patches';
import { PageTable } from '../../src/photometric/body/land/table';
import { BodyPass, ViewRows } from '../../src/photometric/body/pass';
import { madeUpGpu } from './made-up-gpu';
import { makePage } from '../../src/photometric/body/land/page';
import { world } from '../../src/photometric/body/land/relief';
import { ProofView, proofPicture } from '../../src/photometric/gpu/proof-view';
import type { LandStore } from '../../src/photometric/body/land/store';
import { DEEPEST } from '../../src/photometric/body/land/cube';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/photometric/milky-way';
import { createFlightPath } from '../../src/proof/flight-path';
import { skyAndLensingShaderCode } from '../../src/photometric/sky-and-lensing-shader';
import { WgslExec, WgslParser, WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import {
  FRAME_RESOURCES,
  createFrameContext,
  displayGraph,
  type FrameBindings,
} from '../../src/photometric/gpu/frame-graph';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../src/photometric/types';
import {
  buildProofMarks,
  formatDistanceM,
  paintProofOverlay,
  patchLevelColour,
  type ProofReadout,
} from '../../src/proof/debug-view';
import { makeDefaultObs } from '../../src/session/defaults';
import landWgsl from '../../src/shaders/photometric/body/land.wgsl?raw';
import { Dots } from '../../src/ui/screen';

describe('pipeline patch-and-mark debug view (shaderDebugMode = 7)', () => {
  it('is off by default and skips heavy light passes only when enabled', () => {
    const obs = makeDefaultObs();
    expect(obs.shaderDebugMode).toBe(0);

    const names = [
      'lodPipe', 'clearTilesPipe', 'clearBg', 'cullCountPipe', 'cullBg', 'prefixTilesPipe', 'prefixBg',
      'scatterTilesPipe', 'scatterBg', 'spillPipe', 'spillBg', 'spillDispatch', 'shortSortPipe', 'shortSortBg',
      'sortTilesPipe', 'sortBg', 'rasterTilesPipe', 'rasterBg', 'autoExpHistPipe', 'autoExpHistBg',
      'autoExpAdaptPipe', 'autoExpAdaptBg', 'sceneTilesPipe', 'sceneTilesBg', 'fieldKnotsPipe', 'fieldKnotsBg',
      'fieldTestsPipe', 'fieldTestsBg', 'skyCellsPipe', 'skyCellsBg', 'skyDisplayPipe', 'skyDisplayBg',
      'skyLinearPipe', 'skyLinearBg', 'fgEmissionBuf',
    ];
    const b = Object.fromEntries(names.map(n => [n, n])) as Record<string, unknown>;
    b.rasterBg = ['rasterBg'];
    b.lodPassBgs = ['lod0'];
    let dustDispatched = 0;
    b.dustVolume = {
      encode: () => {
        dustDispatched++;
        return { deposited: true, marched: true };
      },
      encodeFront: () => {},
    };
    b.body = { scene: {}, encode: () => {}, at: new Float32Array(3), front: {} };
    b.items = { shades: true, on: false, encodeSun: () => {} };
    b.look = { active: true, encode: () => {}, off: () => {} };

    const normalCtx = createFrameContext(
      b as unknown as FrameBindings,
      slot => ({ beginningOfPassWriteIndex: slot * 2 } as GPUComputePassTimestampWrites),
      slot => ({ beginningOfPassWriteIndex: slot * 2 } as GPURenderPassTimestampWrites),
    );
    normalCtx.runAutoExposure = true;
    expect(displayGraph.plan(normalCtx)).toContain('sun-view');
    expect(displayGraph.plan(normalCtx)).toContain('layer-front');
    expect(displayGraph.plan(normalCtx)).toContain('look');

    const quickCtx = {
      ...normalCtx,
      tsOn: true,
      runAutoExposure: false,
      skipHeavyLight: true,
      displayTarget: () => ({} as GPUTextureView),
    };
    expect(displayGraph.plan({ ...quickCtx, telescope: {} as NonNullable<typeof normalCtx.telescope> })).toEqual(['body-trace', 'compose-display']);
    expect(displayGraph.plan(quickCtx)).not.toContain('sun-view');
    expect(displayGraph.plan(quickCtx)).not.toContain('layer-front');
    expect(displayGraph.plan(quickCtx)).not.toContain('auto-exposure');
    expect(displayGraph.plan(quickCtx)).not.toContain('look');
    expect(displayGraph.plan(quickCtx)).toContain('body-trace');

    const noopPass = {
      setPipeline() {},
      setBindGroup() {},
      dispatchWorkgroups() {},
      dispatchWorkgroupsIndirect() {},
      draw() {},
      end() {},
    };
    const enc = {
      beginComputePass: () => noopPass,
      beginRenderPass: () => noopPass,
    } as unknown as GPUCommandEncoder;
    const mask = displayGraph.execute(enc, quickCtx);
    expect(dustDispatched).toBe(0);
    expect(mask & ((1 << 29) | (1 << 30))).toBe(0);
    expect(FRAME_RESOURCES).toHaveProperty('layer');
  });

  it('executes land_level_rgb and land_patch_debug in WGSL matching the legend palette and drawing outlines', () => {
    const start = landWgsl.indexOf('fn land_level_rgb');
    const end = landWgsl.indexOf('// Radiance the ground sends to the eye.', start);
    const snippet = landWgsl.slice(start, end);
    expect(snippet).toContain('fn land_patch_debug');

    const pixelTest = `
struct LandHit { off: vec3f, at: vec3f, level: f32, far: f32 }
struct Place { front: f32, node: vec2f }
struct Page { page: u32, level: u32, node: vec2f, scale: f32 }
struct Head { name: u32 }
struct Pages { heads: array<Head, 3> }
struct Body { pixel: f32, radius: f32, levels: u32 }
struct Lands { bodies: array<Body, 1> }
const ground = 0u;
const LAND_CELLS = 64.0;
var<private> pages: Pages;
var<private> lands: Lands;
fn face_spot(off: vec3f) -> Place { return Place(1.0, off.xy); }
fn page_spot(f: Place, level: u32) -> Page { return Page(level, level, f.node, 1.0); }
${snippet}
@group(0) @binding(0) var<storage, read_write> ink: array<vec4f, 4>;
@compute @workgroup_size(1)
fn sample_patch(@builtin(global_invocation_id) id: vec3u) {
  lands.bodies[0] = Body(1.0, 1.0, 2u);
  pages.heads[0].name = 2u << 24u;
  pages.heads[1].name = 1u << 24u;
  let node = select(32.0, f32(id.x - 2u), id.x >= 2u);
  let hit = LandHit(vec3f(node, 32.0, 0.0), vec3f(0.0, 0.0, 1.0), select(0.0, 2.0, id.x == 1u), 1.0);
  ink[id.x] = vec4f(land_patch_debug(hit, -hit.at), 1.0);
}
`;
    const ink = new Float32Array(16);
    new WgslExec(new WgslParser().parse(pixelTest)).dispatchWorkgroups('sample_patch', 4, { 0: { 0: ink } });
    patchLevelColour(1).forEach((v, c) => {
      expect(ink[c]).toBeCloseTo(v, 4);
      expect(ink[4 + c]).toBeCloseTo(v, 4);
    });
    expect(ink[8]).toBeCloseTo(.04, 4);
    expect(ink[12]).toBeCloseTo(.96, 4);

    const code = `
${snippet.slice(0, snippet.indexOf('fn land_patch_debug'))}
@group(0) @binding(0) var<storage, read_write> out_rgb: array<vec4f, 26>;
@compute @workgroup_size(1)
fn test_palette(@builtin(global_invocation_id) id: vec3u) {
  let c = land_level_rgb(id.x);
  out_rgb[id.x] = vec4f(c, 1.0);
}
`;
    const out = new Float32Array(4 * 26);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('test_palette', 26, { 0: { 0: out } });
    for (let l = 0; l <= DEEPEST; l++) {
      const want = patchLevelColour(l);
      expect(out[4 * l]!).toBeCloseTo(want[0], 4);
      expect(out[4 * l + 1]!).toBeCloseTo(want[1], 4);
      expect(out[4 * l + 2]!).toBeCloseTo(want[2], 4);

      if (l > 0) {
        const diff = Math.hypot(
          out[4 * l]! - out[4 * (l - 1)]!,
          out[4 * l + 1]! - out[4 * (l - 1) + 1]!,
          out[4 * l + 2]! - out[4 * (l - 1) + 2]!,
        );
        expect(diff).toBeGreaterThan(0.05);
      }
    }
  });

  it('projects simple named marks for galaxies, stars and worlds and paints the legend and readout in Dots', () => {
    const path = createFlightPath({ width: 1280, height: 720 });
    const cam = path.createCamera();

    const info = path.step(cam, 90);

    const starBlock = new Float32Array(4 * RADIATIVE_SPLAT_3D_FLOATS);
    const eye = cameraEye(cam);
    const q = cam.flyQuat!;
    const fwdX = -(2 * (q[0] * q[2] - q[3] * q[1]));
    const fwdY = -(2 * (q[1] * q[2] + q[3] * q[0]));
    const fwdZ = -(1 - 2 * (q[0] * q[0] + q[1] * q[1]));
    for (let k = 0; k < 4; k++) {
      const o = k * RADIATIVE_SPLAT_3D_FLOATS;
      starBlock[o] = eye[0] + fwdX * (0.05 + 0.01 * k) + 0.002 * k;
      starBlock[o + 1] = eye[1] + fwdY * (0.05 + 0.01 * k) - 0.001 * k;
      starBlock[o + 2] = eye[2] + fwdZ * (0.05 + 0.01 * k);
      starBlock[o + Word.log_amp] = 2 - 0.3 * k;
    }

    const inputs = {
      camera: cam,
      kpcPerUnit: MILKY_WAY_KPC_PER_UNIT,
      seed: 1719,
      galaxy: { scene: 'milky_way', seed: 1719 }, universeSeed: 1,
      bodyScene: path.scene,
      flight: path.frames(),
      points: [{ records: starBlock, count: 4 }],
    };
    const marks = buildProofMarks(inputs);
    const land = { under: { sphere: path.world, highM: info.distanceToGroundM + info.terrainM, n: info.underGround },
      patchesByLevel: Uint32Array.of(5, 4), made: { held: 50 }, failedPages: 0, pendingPages: 4, ready: false } as LandStore;
    const { row } = proofPicture({ ...inputs, body: { land, scene: path.scene, tracing: false, partsWaited: false }, loading: [] },
      { totalMs: 4, hierarchyMs: 1, starfieldMs: 2, uniformUploadMs: 1, lodSpawnCpuMs: 0 }, null);
    expect(row).toMatchObject({ frameId: info.frameId, moment: String(info.moment), patchesByLevel: { 0: 5, 1: 4 }, deepestLevel: 1,
      rays: cam.width * cam.height, patchTotal: 9, pagesHeld: 50, loading: ['4 ground pages'], msByPart: { gpuTotal: null, starfield: 2 } });
    expect(row.distanceToGroundM).toBeCloseTo(info.distanceToGroundM, 3);
    expect(row.starsDrawn).toBe(marks.filter(m => m.kind === 'star' || m.shines).length);
    expect(row.galaxiesDrawn).toBe(marks.filter(m => m.kind === 'galaxy').length);
    expect(buildProofMarks({ ...inputs, points: [{ ...inputs.points[0]!, weight: () => 0 }] }).some(m => m.kind === 'star')).toBe(false);

    expect(marks.some(m => m.kind === 'world' && m.name === 'World')).toBe(true);
    expect(marks.some(m => m.kind === 'galaxy')).toBe(true);
    expect(marks.some(m => m.kind === 'star' && m.name.length > 0)).toBe(true);

    const hidden = Float32Array.of(fwdX, fwdY, fwdZ, .8);
    expect(buildProofMarks({ ...inputs, hidden }).some(m => m.kind === 'star')).toBe(false);

    const readout: ProofReadout = {
      distanceToGroundM: info.distanceToGroundM,
      distanceText: formatDistanceM(info.distanceToGroundM),
      frameId: info.frameId,
      patchesByLevel: { 0: 2, 1: 12, 2: 16 },
      patchTotal: 30,
      pagesHeld: 42,
      deepestLevel: 2,
      starsDrawn: 48210,
      galaxiesDrawn: 24,
      rays: 1280 * 720,
      moment: String(info.moment), failedPages: 0,
      msByPart: {
        cpuTotal: 1.4,
        hierarchy: 0.6,
        starfield: 0.4,
        upload: 0.4,
        gpuTotal: 2.2,
        body: 1.5,
        compose: 0.6,
      },
      loading: ['ground 4p'],
    };

    const dots = new Dots(640, 360);
    paintProofOverlay(dots, readout, marks, 2, path.world.radiusM);

    let readoutLit = 0;
    let legendLit = 0;
    for (let y = 0; y < 120; y++) {
      for (let x = 0; x < 240; x++) if (dots.data[y * dots.w + x]) readoutLit++;
      for (let x = dots.w - 140; x < dots.w; x++) if (dots.data[y * dots.w + x]) legendLit++;
    }
    expect(readoutLit).toBeGreaterThan(200);
    expect(legendLit).toBeGreaterThan(200);
  });
});

it('keeps a parent until all its children are resident, ignores prefetch and preserves the fifth soil', () => {
  const table = new PageTable(14), patches = new GroundPatches(table.capacity);
  const roots = Array.from({ length: 6 }, (_, face) => ({ ball: 0, face, level: 0, i: 0, j: 0 }));
  const names = [...roots, ...[0, 1].flatMap(face => [0, 1, 2, 3].map(k => ({ ball: 0, face, level: 1, i: k & 1, j: k >> 1 })))];
  const reads = names.map((name, i) => ({ name, slot: i === 9 ? -1 : table.take(name, 1), when: i >= 10 ? 1 : 0 }));
  patches.add(table, reads);
  expect([...patches.levels.slice(0, 2)]).toEqual([6, 0]);
  reads[9]!.slot = table.take(names[9]!, 1);
  patches.clear();
  patches.add(table, reads);
  expect([...patches.levels.slice(0, 2)]).toEqual([5, 4]);
  const words = new Uint32Array(14).fill(0x00fe1234);
  patches.write(table, words, 0, 1);
  expect(words[reads[0]!.slot]).toBe(0x02fe1234);
  expect(words[reads[9]!.slot]).toBe(0x01fe1234);
  expect(words[reads[10]!.slot]).toBe(0x00fe1234);
  patches.clear();
  patches.write(table, words, 0, 1);
  expect(words.every(x => x === 0x00fe1234)).toBe(true);
});

it('reuses a parent freed by its last child in the same picture without taking a root', () => {
  const t = new PageTable(3), root = { ball: 0, face: 0, level: 0, i: 0, j: 0 };
  for (let level = 0; level <= 2; level++) expect(t.take({ ...root, level }, 1)).toBeGreaterThanOrEqual(0);
  for (const face of [1, 2]) expect(t.take({ ...root, face }, 2)).toBeGreaterThanOrEqual(0);
  expect(t.find(root)).toBeGreaterThanOrEqual(0);
});

it('counts a fading page only once when more spare slots are needed', () => {
  const t = new PageTable(5), root = { ball: 0, face: 0, level: 0, i: 0, j: 0 };
  t.take(root, 1);
  for (let k = 0; k < 4; k++) t.take({ ...root, level: 1, i: k & 1, j: k >> 1 }, 1, true);
  t.tend(2, 1);
  t.tend(3, 2);
  expect(t.slots().filter(s => t.since[s]! < 0)).toHaveLength(2);
});

it('composes the existing ground layer and marks directly in the display shader', () => {
  const shader = new WgslReflect(skyAndLensingShaderCode());
  const display = shader.entry.fragment.find(entry => entry.name === 'fs_display')!;
  const bindings = new Map(display.resources.map(r => [r.name, r.binding]));
  expect(bindings.get('layer_light')).toBe(27);
  expect(bindings.get('layer_through')).toBe(28);
  expect(bindings.get('marks')).toBe(31);
  expect(shader.entry.fragment.find(entry => entry.name === 'fs_main')!.resources.some(r => r.name === 'marks')).toBe(false);
});

it('writes the debug parameter, six real pages and the readout through the body pass without optional lighting', () => {
  const { device, digest } = madeUpGpu();
  const path = createFlightPath({ width: 640, height: 360 }), camera = path.createCamera(), first = path.step(camera, 0);
  const body = new BodyPass(device), view = new ProofView(device);
  const w = world(path.world.land!, path.world.radiusM);
  body.makePage = job => makePage(w, job.face, job.level, job.i, job.j);
  body.scene = path.scene;
  expect(body.debug).toBe(false);
  body.debug = true;
  body.size(camera.width, camera.height);
  body.write(camera, path.frames(), 1, 1, { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]], z: 0 });
  const bytes = (body as unknown as { view: GPUBuffer }).view.getMappedRange();
  expect(new Uint32Array(bytes)[ViewRows.float('more', 'patches')]).toBe(1);
  expect(body.partsWaited).toBe(false);
  expect(body.land.ready).toBe(true);
  expect(view.prepare(640, 360)).toBe(true);
  expect(view.prepare(640, 360)).toBe(false);
  const blank = digest(view.texture);
  const row = view.write({ camera, flight: path.frames(), body, galaxy: { scene: 'milky_way', seed: 3 },
    kpcPerUnit: MILKY_WAY_KPC_PER_UNIT, seed: 3, universeSeed: 1, points: [], loading: [] },
    { totalMs: 3, hierarchyMs: 1, uniformUploadMs: 1, starfieldMs: 1, lodSpawnCpuMs: 0 }, null);
  expect(row.distanceToGroundM! / first.distanceToGroundM).toBeCloseTo(1, 12);
  expect(row).toMatchObject({ patchTotal: 6, pagesHeld: 6, loading: [], patchesByLevel: { 0: 6 } });
  expect(digest(view.texture)).not.toBe(blank);
  expect(view.prepare(1280, 800)).toBe(true);
  view.destroy();
  body.destroy();
});
