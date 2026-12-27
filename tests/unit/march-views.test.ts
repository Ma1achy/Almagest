import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { markedShader, resolveShaderImports } from '../../src/engine/shader-imports';
import { VT_MARCH_WGSL } from '../../src/engine/volume/fill';
import { marchWith } from '../../src/engine/volume/march-wgsl';

const marked = markedShader(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl');
const photo = resolveShaderImports(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl');

it('keeps the photographic march byte for byte', () => {
  expect(createHash('sha256').update(photo).digest('hex')).toBe('f814ecce9659f99da7fb548075d8deb5f27f18b1ee765d84fcedf38352fd5712');
});

import { WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { heatCode } from '../../src/engine/volume/heat-shaders';

it('builds a private counter variant of the resolved shader', () => {
  const code = heatCode(marked);
  expect(photo).not.toContain('heat_index');
  expect(code).toContain('heat_index');
  expect(new WgslParser().parse(code).length).toBeGreaterThan(0);
});

import { WgslExec } from 'wgsl_reflect/wgsl_reflect.module.js';
import { bands, elapsedMs, rayPosition } from '../../src/engine/volume/inspect-march';
import { EVENT_WORDS, HEADER_WORDS, RAY, RAY_WORDS, eventsOf, rayAt, type MarchRows } from '../../src/engine/volume/ray-record';
import { marchPicture } from '../../src/engine/volume/march-view';
import { describeRow, marchWork } from '../../src/engine/volume/march-work';
import { pageSource } from '../../src/engine/volume/ray-reuse';
import { inspectView, pointDemand } from '../../src/engine/inspect-view';
import { views } from '../../src/engine/debug-views';

function frame(width: number, height: number): MarchRows {
  return { width, height, firstRow: 0, words: new Uint32Array(width * height * RAY_WORDS), times: [] };
}

it('names a slow top-edge kernel and the responsible partial tile, excluding other kernels on its rows', () => {
  const data = frame(33, 3);
  const plant = (x: number, y: number, kernel: number, steps: number, regions: number) => {
    const i = (x + y * data.width) * RAY_WORDS;
    data.words.set([kernel, 1, 3, 77, kernel, 1, steps], i);
    data.words[i + RAY.regions] = regions;
  };
  plant(0, 0, 1, 3, 0);
  plant(16, 1, 4, 8, 2);
  plant(32, 0, 4, 400, 16);
  plant(32, 1, 4, 25, 1);
  plant(32, 2, 4, 53, 9);
  data.times = [{ firstRow: 0, kernel: 'ks_light', ms: .1 }, { firstRow: 0, kernel: 'ks_prim', ms: 65 }, { firstRow: 2, kernel: 'ks_prim', ms: .3 }];
  const work = marchWork(data);
  expect(work.busiest).toMatchObject({ x: 32, y: 0, steps: 425, regions: 17, cause: 'HII slot 77' });
  expect(work.slowest).toMatchObject({ kernel: 'ks_prim', ms: 65, steps: 433, regions: 19 });
  expect(describeRow(work.slowest!)).toContain('HII slot 77');
  const time = marchPicture(data, 'time');
  expect([time.values[0], time.values[32], time.values[98]]).toEqual([.1, 65, .3]);
  expect([...time.data.slice(128, 132)]).toEqual([255, 236, 83, 255]);
  expect(marchPicture(data, 'reason').values[32]).toBe(5);
  data.times = [];
  expect(() => marchPicture(data, 'time')).toThrow('timestamps');
});

it('keeps the production fade position through band, stripe and odd frame edges', () => {
  const all = [...bands(21, 14, 10, true)];
  expect(all.map(b => b.centre)).toEqual([4,4,4,4,9,12,12,18,18,18,18]);
  expect(all.at(-1)?.rows).toBe(1);
  expect(rayPosition({ pixel: [4, 3] }, [5, 4], 1)).toEqual([2, 1]);
  expect(() => rayPosition({ pixel: [0, -1] }, [5, 4], 1)).toThrow();
  expect(elapsedMs(10000000000000001n, 10000000001500001n)).toBe(1.5);
  expect(elapsedMs(5n, 4n)).toBeNull();
});

it('marks faults before colour conversion and keeps a missing ray separate from a black ray', () => {
  const data = frame(7, 1);
  const f = new Float32Array(data.words.buffer);
  [0, NaN, -1, -Infinity, 2 ** 76, 0, 0].forEach((light, i) => {
    const at = i * RAY_WORDS;
    if (i !== 5) data.words.set([2, 1], at + RAY.kernel);
    f[at + RAY.light] = light;
  });
  const result = marchPicture(data, 'faults', undefined, Uint8Array.of(0,0,0,0,0,0,1));
  expect([...result.values]).toEqual([0,1,2,3,4,5,6]);
  expect(new Set(result.scale.map(k => k.colour)).size).toBe(7);
});

it('separates reused, near and filled rays at the actual page margins', () => {
  const now = [1,0,0,5, 0,1,0,5, 0,0,1,5, 0,0,0,10];
  const page = { now, page: now, age: .25, need: [0,0,5,5], depth: 1, near: 0 };
  expect(pageSource(page, 2, 2)).toEqual({ source: 1, age: .25, motionPx: 0, stale: false });
  expect(pageSource(page, 0, 0).source).toBe(3);
  expect(pageSource({ ...page, near: 1, age: 2 }, 2, 2)).toMatchObject({ source: 2, stale: true });
  expect([...pointDemand(Uint32Array.of(2,5,3,7), Uint32Array.of(8,9), true)]).toEqual([0,1]);
});

it('gives the bare host numeric values and a labelled scale from the same list', async () => {
  const data = frame(1, 1);
  data.words[RAY.steps] = 80;
  const { image } = await inspectView({ inspectMarch: async () => data } as never, 'steps');
  expect(image.scale.map(k => k.value)).toEqual([0,40,80]);
  expect(new Set(views.map(v => v.id)).size).toBe(views.length);
  expect(views.every(v => v.sentence && v.scale)).toBe(true);
});

it('executes the WGSL counters on a tiny ray and recovers the ordered cell, reads and contributions', () => {
  const code = heatCode(marked);
  const helpers = code.slice(code.indexOf('const HEAT_requested'));
  const shader = `
    alias Light = vec3f;
    struct Stats { heat: array<u32> }
    @group(0) @binding(0) var<storage,read_write> vt_stats: Stats;
    const band = vec4u(0,1,1,1);
    struct KsGeom { dir: vec3f, d_len: f32, near: f32, k_term: f32, term_tau: f32 }
    struct Obs { screen_cfg: vec4f, flux_cfg: vec4f }
    var<private> obs: Obs;
    struct Page { cell: vec4i }
    struct System { root_lo: vec4i }
    struct Record { centre: vec3f, params: vec4f }
    var<private> vt_nodes: array<Page,2>;
    var<private> vt_systems: array<System,1>;
    var<private> vt_prims_buf: array<Record,1>;
    const VT_PRIM_CLOUD = 1u; const VT_PRIM_HII = 3u; const VT_PRIM_CLUSTER = 4u;
    const VT_PRIM_SUM = 5u; const VT_PRIM_SHELL = 7u; const VT_PRIM_PN = 8u;
    const DV_MAX_STEPS = 20u;
    fn vt_node_level(n: Page) -> i32 { return n.cell.w; }
    fn l_show(v: Light) -> vec3f { return v; }
    fn l_any(v: Light) -> bool { return any(v > vec3f(0)); }
    var<private> m_tau: f32;
    var<private> m_trans: vec3f;
    var<private> m_emis: vec3f;
    ${helpers}
    @compute @workgroup_size(1) fn main() {
      let gid = vec2u(0);
      obs.flux_cfg.y = 1.0;
      vt_nodes[0].cell = vec4i(-1, 2, 3, 4);
      let g = KsGeom(vec3f(0,0,1), 1.0, 0.0, 1.0, 0.9);
      heat_begin(gid, g);
      heat_open(0.0, 2.0); heat_cell(0u, 0u); heat_read(0u, 0u, VT_PRIM_CLOUD);
      heat_step(1.0); heat_step(2.0);
      heat_interval(1.0, 2.0, 0.0, vec3f(1));
      m_emis += vec3f(1);
      heat_open(2.0, 3.0); heat_cell(0u, 1u); heat_read(0u, 0u, VT_PRIM_HII);
      heat_step(3.0); heat_interval(2.0, 3.0, 1.0, vec3f(0));
      m_tau += 1.0;
      heat_finish(gid, 3u, g);
    }`;
  const room = HEADER_WORDS + RAY_WORDS;
  const result = new Uint32Array(room + 6 * EVENT_WORDS);
  result[3] = room;
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', 1, { 0: [result] });
  const data = frame(1,1);
  data.words.set(result.slice(HEADER_WORDS, room));
  expect(rayAt(data, 0, 0)).toMatchObject({ steps: 3, empty: 1, cells: 2, levels: 2, deepest: 4, clouds: 1, regions: 1, stop: 'Opaque', tau: 1 });
  const log = eventsOf(result.slice(room), result[4]!);
  expect(log.truncated).toBe(false);
  expect(log.spans).toMatchObject([
    { steps: 2, cells: [{ cell: [-1,2,3] }], reads: [{ kind: 'CLOUD' }], tau: 0, light: [1,1,1] },
    { steps: 1, cells: [{ node: 1 }], reads: [{ kind: 'HII' }], tau: 1, light: [0,0,0] },
  ]);
  expect(eventsOf(result.slice(room), 7).truncated).toBe(true);
});

import { pixel } from '../../src/ui/commands-inspect';

it('answers one screen pixel in words and JSON with one contribution for two overlapping cells', async () => {
  const data = frame(1, 1);
  data.words.set([3,2,0,0,3,1,4,1,7,2]);
  const span = { fromU: 1, toU: 3, steps: 4, tau: .5, light: [1,2,3], reads: [],
    cells: [{ system: 0, node: 1, level: 0, cell: [1,2,3] }, { system: 1, node: 3, level: 1, cell: [4,5,6] }] };
  const e = {
    view: () => ({ mode: 'fly', width: 2, height: 2, fovYDeg: 40, flyPos: [0,0,0], flyYaw: 0, flyPitch: 0 }),
    history: { hash: () => '#place' }, starAt: () => null,
    session: { params: { seed: 1 }, clock: { now: 0 }, renderer: {
      probeOctree: () => null,
      inspectMarch: async () => ({ ...data, pixel: [0,0], direction: [0,0,-1], spans: [span], truncated: false }),
      raySources: async () => ({ at: () => ({ source: 0, stale: false }) }),
    } },
  } as never;
  const words = await pixel(e, '1 0');
  expect(words).toContain('system 0 node 1');
  expect(words).toContain('system 1 node 3');
  expect(words.match(/depth 0\.5/g)).toHaveLength(1);
  expect(JSON.parse(await pixel(e, '1 0 json'))).toMatchObject({
    x: 1, y: 0, address: '#place', ray: { kernel: 'ks_denseN', steps: 4, stop: 'Left the volume' },
    spans: [span], tile: { why: 'Several systems' }, row: { ms: null },
  });
  data.words.fill(0);
  const missing = JSON.parse(await pixel(e, '1 0 json'));
  expect(missing.ray.stop).toBe('No ray');
  expect(missing.ray).not.toHaveProperty('endU');
});
