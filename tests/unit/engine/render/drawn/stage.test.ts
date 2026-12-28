import { type DrawnScene, drawnScene } from '../../../../../src/engine/render/drawn/placement/anchors';
import { readFileSync } from 'node:fs';
import { firstDots } from '../../../../../src/engine/render/drawn/lines/dots';
import { type CameraState, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { beforeAll, vi, describe, it, expect } from 'vitest';
import { generateProceduralSplats, defaultParams } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { recorder } from './recorder';
import { DrawnStage } from '../../../../../src/engine/render/drawn/paint/stage.gpu';
import { recording } from '../gpu/recording';
import { type ModeId, MODES } from '../../../../../src/engine/render/drawn/marks/paper';
import type { PageView, PageSetup } from '../../../../../src/engine/render/drawn/page/paint.worker';
import { withDefaults } from '../../../../../src/engine/render/drawn/lines/params';
import { MOST, pencilPaths, PATH_WORDS, PLACES, pencilSeats, nearBalls, ballPaths, LAYERS } from '../../../../../src/engine/render/drawn/marks/paths';
import { drawnUniform, drawnShader } from '../../../../../src/engine/render/drawn/records';
import { BALL_FLOATS } from '../../../../../src/engine/simulate/worlds/ball-rows';
import { pencilShader } from '../../../../../src/engine/render/drawn/paint/pencil.gpu';
import { oilShader } from '../../../../../src/engine/render/drawn/marks/coats';
import { washShader } from '../../../../../src/engine/render/drawn/marks/wash';
import { keyShader } from '../../../../../src/engine/render/drawn/key/shader';
import { thingsShader } from '../../../../../src/engine/render/drawn/marks/shader';

Object.assign(
  globalThis,
  {
    GPUBufferUsage: { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 },
    GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 } }
);
const ANCHORS = 24000;
let scene: DrawnScene;
const drawnFile = (n: string) => JSON.parse(readFileSync(new URL(`../../../../../public/drawn/${n}.json`, import.meta.url), 'utf8')),
  sheets = { strokes: drawnFile('strokes'), penlines: drawnFile('penlines'), dots: firstDots(drawnFile('dots')), cores: drawnFile('cores'), sketches: drawnFile('sketches') };
const hand = JSON.parse(readFileSync(new URL('../../../../../public/drawn/hand.json', import.meta.url), 'utf8')),
  view = (w: number, h: number, more: Partial<CameraState> = {}): CameraState => ({ ...defaultCamera(w, h), inclDeg: 45, azDeg: 30, ...more });
beforeAll(
  () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    scene = drawnScene(generateProceduralSplats(defaultParams({ seed: 11 })), ANCHORS, 256, 160, sheets);
  },
  300000
);
function stage() {
  const r = recorder(),
    s = new DrawnStage(r.device, '/'),
    t = (label: string, w: number, h: number, format: GPUTextureFormat) => r.device.createTexture({ label, size: [w, h], format, usage: 6 });
  s['art'] = {
    dots: t('dots', 64, 64, 'r8unorm'),
    stars: t('stars', 64, 64, 'r8unorm'),
    paper: t('paper', 1024, 1024, 'rgba8unorm'),
    strokes: t('strokes', 512, 64, 'r8unorm'),
    pieces: t('pieces', 1024, 640, 'r8unorm'),
    stamps: { dots: t('dots sheet', 2048, 512, 'r8unorm'), knots: t('knots', 768, 480, 'r8unorm'), cores: t('cores', 1152, 384, 'r8unorm'), sparks: t('sparks', 768, 256, 'r8unorm') },
    sheets,
    fill: [1],
    hand,
    count: [256, 160] };
  s['blots'] = r.device.createBuffer({ label: 'hand', size: 4096, usage: 136 });
  s['asked'] = 'test';
  s.take('test', scene);
  return { ...r, s, cuts: 0 };
}
const target = recording<GPUTextureView>({ label: 'target' });
const frame = async (r: ReturnType<typeof stage>, mode: ModeId, w: number, h: number, more?: Partial<CameraState>, balls?: Float32Array, lines?: 'grown' | 'scans') => {
  for (let i = 0; !r.s.ready({ mode, lines }, 'rgba8unorm'); i++) { if (i > 99 || !r.s.waiting) throw new Error(mode + ' never ready');
  await new Promise(f => setTimeout(f, 0)); }
  r.work.length = 0;
  r.s.picture(w, h, 'rgba8unorm');
  r.s.encode(r.enc, target, view(w, h, more), { mode, lines }, { balls, between: () => { r.cuts++; } });
  return r.work.slice();
};

describe('the stage on a device that only writes things down', () => {
  it(
    'binds in every mode just what the shaders read, also after a change of size, mode and galaxy',
    async () => {
      const r = stage();
      for (const m of Object.keys(MODES) as ModeId[]) for (const [w, h] of [[960, 600], [1512, 945], [960, 600]] as const) await frame(r, m, w, h);
      r.s['asked'] = 'again';
      r.s.take('again', scene);
      for (const m of Object.keys(MODES) as ModeId[]) await frame(r, m, 640, 400);
      expect(r.wrong).toEqual([]);
      r.s.destroy();
      expect(r.bytes()).toBeLessThan(1e4);
    }
  );
  it(
    'lays the scanned strokes in place of the arms\' lines in ink and chalk, and a drawn core in place of the scribbled heart',
    async () => {
      const r = stage(),
        of = (w: { pass: string; instances?: number }[], p: string) => w.find(x => x.pass === p)?.instances ?? 0,
        plain = await frame(r, 'ink', 960, 600, undefined, undefined, 'grown'),
        laid = await frame(r, 'ink', 960, 600);
      expect(of(plain, 'drawn vs_ribbon')).toBe(0);
      expect(of(laid, 'drawn vs_ribbon')).toBeGreaterThan(300);
      expect(of(plain, 'drawn vs_hatch')).toBe(0);
      expect(of(laid, 'drawn vs_hatch')).toBeGreaterThan(50);
      expect(of(laid, 'drawn vs_line')).toBe(0);
      expect(of(plain, 'drawn vs_line')).toBeGreaterThan(1000);
      expect(of(laid, 'drawn vs_stamp')).toBe(1);
      expect(r.wrong).toEqual([]);
    }
  );
  it(
    'lays drawn arms in place of the strokes, and a whole sketch on top',
    async () => {
      const r = stage(),
        sum = (w: { pass: string; instances?: number }[], p: string) => w.filter(x => x.pass === p).reduce((n, x) => n + x.instances!, 0),
        go = async (sketch?: 'arms' | 'whole' | 'envelope') => {
          r.work.length = 0;
          await frame(r, 'ink', 960, 600);
          r.work.length = 0;
          r.s.encode(r.enc, target, view(960, 600), { mode: 'ink', sketch }, {});
          return r.work.slice();
        },
        plain = await go(),
        arms = await go('arms'),
        whole = await go('whole');
      expect(sum(arms, 'drawn vs_ribbon')).toBeLessThan(sum(plain, 'drawn vs_ribbon'));
      expect(sum(arms, 'drawn vs_pen') + sum(arms, 'drawn vs_stamp')).toBeGreaterThan(sum(plain, 'drawn vs_pen') + sum(plain, 'drawn vs_stamp'));
      expect(sum(whole, 'drawn vs_pen')).toBeGreaterThan(20);
      expect(sum(whole, 'drawn vs_ribbon')).toBe(sum(plain, 'drawn vs_ribbon'));
      expect(r.wrong).toEqual([]);
    }
  );
  it('draws the deep field of this view, makes it anew only when the eye moves, and leaves no buffer behind', async () => {
    const r = stage(),
      go = (az: number, more = {}) => {
        r.work.length = 0;
        r.s.encode(r.enc, target, view(960, 600, { azDeg: az }), { mode: 'ink', ...more }, {});
        return r.work.filter(x => x.pass === 'drawn vs_stamp' || x.pass === 'drawn vs_pen').reduce((n, x) => n + x.instances!, 0);
      };
    await frame(r, 'ink', 960, 600);
    r.s['params'] = defaultParams({ seed: 11 });
    const plain = go(0),
      sky = go(0, { field: .35 }),
      first = r.s['pages']['behind'];
    expect(sky).toBeGreaterThan(plain + 50);
    go(0, { field: .35 });
    expect(r.s['pages']['behind']).toBe(first);
    const held = r.bytes();
    for (let i = 1; i < 12; i++) go(30 * i, { field: .35 });
    expect(r.s['pages']['behind']).not.toBe(first);
    expect(r.bytes()).toBeLessThan(held + 2e6);
    expect(go(0, { crossing: 'ghost' })).toBeGreaterThan(plain + 5000);
    expect(go(0, { crossing: 'trail' })).toBeGreaterThan(plain + 200);
    expect(r.wrong).toEqual([]);
  });
  it('draws a page of the first engine by itself, asks for one at a time, and lets go of the last', async () => {
    type Message = PageView & { setup?: PageSetup };
    class PageWorker {
      onmessage?: (e: { data: unknown }) => void;
      asked: Message[] = [];
      over = false;
      constructor() { made.push(this); }
      postMessage(message: Message) { this.asked.push(message); }
      terminate() { this.over = true; }
    }
    const made: PageWorker[] = [];
    vi.stubGlobal('Worker', PageWorker);
    const r = stage(),
      page = { P: withDefaults({ seed: 11 }), k: 1 },
      go = (az: number, more: object = { page }) => {
        r.work.length = 0;
        r.s.encode(r.enc, target, view(960, 600, { azDeg: az }), { mode: 'ink', field: .35, dots: 'first', ...more }, {});
        return r.work.filter(x => x.instances !== undefined).map(x => [x.pass, x.instances]);
      };
    await frame(r, 'ink', 960, 600);
    r.s['params'] = defaultParams({ seed: 11 });
    expect(go(0)).toEqual([['drawn page', 1]]);
    expect(made).toHaveLength(1);
    expect(made[0]!.asked).toHaveLength(1);
    expect(made[0]!.asked[0]!.setup!.ask).toEqual(page);
    expect(made[0]!.asked[0]!.far).toBeGreaterThan(6);
    expect(r.s.waiting).toBe(true);
    go(5);
    go(9);
    expect(made[0]!.asked).toHaveLength(1);
    const rows = (n: number) => new Float32Array(24 * n),
      answer = (w = made[0]!) => w.onmessage!({ data: { pens: rows(7), quads: rows(3), stamps: { dots: rows(5), knots: rows(0), cores: rows(1), sparks: rows(2), pieces: rows(4) } } });
    answer();
    expect(made[0]!.asked).toHaveLength(2);
    expect(made[0]!.asked[1]!.setup).toBeUndefined();
    expect(made[0]!.asked[1]!.cam.az).toBeCloseTo(9, 3);
    const held = r.bytes();
    answer();
    expect(r.bytes()).toBe(held);
    expect(r.s.waiting).toBe(false);
    expect(go(9).filter(([p]) => p !== 'drawn page')).toEqual([
      ['drawn vs_stamp', 1],
      ['drawn vs_quad', 3],
      ['drawn vs_pen', 7],
      ['drawn vs_stamp', 4],
      ['drawn vs_stamp', 5],
      ['drawn vs_stamp', 2]
    ]);
    expect(made[0]!.asked).toHaveLength(2);
    go(9, { page: { ...page, P: { ...page.P, mTime: 1.5 } } });
    expect(made).toHaveLength(1);
    expect(made[0]!.asked[2]!.time).toBe(1.5);
    expect(go(9, {}).some(([p]) => p === 'drawn vs_dot')).toBe(true);
    expect(made[0]!.over).toBe(true);
    expect(r.wrong).toEqual([]);
  });
  it(
    'offers a cut between its heavy passes, in every mode',
    async () => { const r = stage(); for (const m of Object.keys(MODES) as ModeId[]) { r.cuts = 0; await frame(r, m, 960, 600); expect(r.cuts, m).toBeGreaterThan(1); } }
  );
  it(
    'waits for its pipelines without holding a frame, and says so',
    async () => {
      const r = stage();
      expect(r.s.ready({ mode: 'oil' }, 'rgba8unorm')).toBe(false);
      expect(r.s.waiting).toBe(true);
      await frame(r, 'oil', 960, 600);
      expect(r.s.waiting).toBe(false);
      const n = r.pipelines.length;
      r.s['asked'] = 'next';
      r.s.take('next', scene);
      expect(r.s.ready({ mode: 'oil' }, 'rgba8unorm')).toBe(true);
      expect(r.pipelines.length).toBe(n);
    }
  );
  it(
    'makes the pipelines of a mode when it is chosen, and no others',
    async () => {
      const r = stage();
      expect(r.pipelines).toEqual([]);
      await frame(r, 'graphite', 960, 600);
      expect(r.pipelines.filter(p => /oil|wash|drawn (wanted|vs_)/.test(p))).toEqual([]);
      const n = r.pipelines.length;
      await frame(r, 'graphite', 960, 600);
      expect(r.pipelines.length).toBe(n);
      await frame(r, 'ink', 960, 600);
      expect(r.pipelines.filter(p => /oil|^wash/.test(p))).toEqual([]);
    }
  );
  it('costs a bounded number of strokes, and no more on a larger page', async () => {
    const count = async (w: number, h: number) => {
      const r = stage();
      await frame(r, 'wash', w, h);
      return {
        ...r.s['pencil']!.asked,
        vertices: r.work.reduce((n, x) => n + (x.vertices ?? 0) * Math.max(0, x.instances ?? 0), 0),
        groups: r.work.reduce((n, x) => n + (x.groups ?? 0), 0),
        megabytes: Math.round(r.bytes() / 1e6) };
    },
      a = await count(960, 600),
      b = await count(3024, 1890);
    console.info('pencil and watercolour, asked of the card at 960 x 600 and 3024 x 1890:', JSON.stringify([a, b]));
    expect(b.seats).toBeLessThan(MOST / 2); expect(b.seats).toBeLessThan(2.6 * a.seats); expect(b.paths).toBe(a.paths); expect(b.paths).toBeLessThan(900);
    for (const m of ['oil', 'watercolour', 'ink', 'chalk'] as ModeId[]) {
      const r = stage();
      await frame(r, m, 3024, 1890);
      console.info(m, 'at 3024 x 1890:', JSON.stringify(r.work.map(x => [x.pass, x.groups ?? [x.vertices, x.instances]])), Math.round(r.bytes() / 1e6), 'MB');
    } }, 60000);
});

describe('pencil illustrations', () => {
  it(
    'makes the same strokes for the same galaxy, arms in many',
    () => {
      const g = generateProceduralSplats(defaultParams({ seed: 11 })), a = pencilPaths(g.structureCtx), b = pencilPaths(g.structureCtx);
      expect(a).toEqual(b);
      expect(a.data.length).toBe(a.count * PATH_WORDS);
      expect(a.data.every(Number.isFinite)).toBe(true);
      expect(PLACES).toBe(13);
      let arms = 0;
      for (let i = 0; i < a.count; i++) if (a.data[i * PATH_WORDS + 3] === 1) arms++;
      expect(arms).toBeGreaterThanOrEqual(80);
    }
  );
  it('keeps hatching on its place while the eye turns, and lets few strokes come or go', () => { const at = (az: number, more = {}) => {
    const u = drawnUniform(view(960, 600, { azDeg: az, ...more }), { mode: 'wash' }, 960, 600, 0, 0, 1024),
      s = pencilSeats(u, 960, 600, u[47]!, scene.pencil!),
      n = new Uint32Array(s.data.buffer),
      m = new Map<string, number[]>();
    for (let i = 0; i < s.count; i++) if (n[12 * i + 9]! < 3) m.set(`${n[12 * i + 8]}:${n[12 * i + 9]}`, [...s.data.subarray(12 * i, 12 * i + 4)]);
    return m;
  },
    a = at(30),
    b = at(30.25);
    let kept = 0;
    expect(a.size).toBeGreaterThan(200);
    for (const [k, v] of a) { const w = b.get(k);
    if (!w) { expect(v[3]!).toBeLessThan(.5);
    continue; }
    expect(w.slice(0, 3)).toEqual(v.slice(0, 3));
    if (Math.abs(w[3]! - v[3]!) < .12) kept++; }
    expect(kept / a.size).toBeGreaterThan(.9); });
  it('draws a planet near by as a ball: its limb in many strokes on the outline, its hatching on the ground that faces the eye', async () => {
    const t = new Float32Array(BALL_FLOATS),
      z = -6,
      u = drawnUniform(view(960, 600), { mode: 'wash' }, 960, 600, 0, 0, 1024),
      l = Math.hypot(1, .5, z);
    t.set([1 / l, .5 / l, z / l, l * 6000, 1 / l, 0, 6000, 0, 1 / 6, .5 / 6, 1]);
    t.set([.2, .9, .3], 20);
    u[15] = 1200;
    const [b] = nearBalls(t, BALL_FLOATS, u, 600);
    expect(b!.R).toBeGreaterThan(150);
    expect(b!.R).toBeLessThan(230);
    const paths = ballPaths([b!], 1),
      off: number[] = [];
    for (let i = 0; i < paths.length / PATH_WORDS; i++) for (let k = 1; k <= PLACES; k++) {
      const o = i * PATH_WORDS + 4 * k, x = u[3]! - paths[o]! / paths[o + 2]! * 1200, y = u[7]! - paths[o + 1]! / paths[o + 2]! * 1200;
      off.push(Math.hypot(x - b!.x, y - b!.y) - b!.R);
    }
    expect(paths.length / PATH_WORDS).toBe(28);
    expect(Math.max(...off.map(Math.abs))).toBeLessThan(14);
    const s = pencilSeats(u, 960, 600, 1, scene.pencil!, [b!]),
      n = new Uint32Array(s.data.buffer);
    let on = 0;
    for (let i = 0; i < s.count; i++) if (n[12 * i + 9]! > 4) {
      on++;
      const p = [0, 1, 2].map(k => s.data[12 * i + k]!), m = p.map((v, k) => v - b!.at[k]!);
      expect(Math.hypot(...m)).toBeCloseTo(1, 4);
      expect(m.reduce((a, v, k) => a - v * p[k]!, 0)).toBeGreaterThan(0);
    }
    expect(on).toBeGreaterThan(100);
    expect(on).toBeLessThan(2000);
    const r = stage();
    await frame(r, 'wash', 960, 600, undefined, t);
    await frame(r, 'graphite', 960, 600);
    await frame(r, 'wash', 960, 600, undefined, t);
    expect(r.wrong).toEqual([]); });
  it(
    'gives the card the numbers the seats were made with',
    () => { const code = pencilShader(), row = new RegExp('const LONG = array<f32, 8>\\(([^)]*)\\)').exec(code)![1]!.split(',').map(Number);
    expect(row).toEqual(LAYERS.map(l => l.long)); }
  );
});

const SHADERS = () => [pencilShader(), oilShader(), washShader(), keyShader(), thingsShader(), drawnShader('cells'), drawnShader('marks'), drawnShader('page')];
it('writes shaders that a strict reader takes too', () => {
  for (const code of SHADERS()) {
    const bound = new Set([...code.matchAll(/@binding\(\d+\) var(?:<[^>]*>)? (\w+)/g)].map(m => m[1]!)), rest = code.replace(/\/\/.*$/gm, '').replace(/@binding\(\d+\) var(?:<[^>]*>)? \w+/g, '');
    for (const m of rest.matchAll(/\b(?:let|var) (\w+)|[(,]\s*(\w+)\s*:/g)) if (m[1] !== 'd' && m[2] !== 'd' && bound.has(m[1] ?? m[2]!)) throw new Error('a local named like a binding: ' + m[0]);
  }
  for (const code of SHADERS()) for (const line of code.replace(/\/\*.*?\*\//g, '').split('\n').map(l => l.replace(/\/\/.*$/, ''))) {
    let l = line,
      was = '';
    while (was !== l) { was = l;
    l = l.replace(/[A-Za-z_]\w*(<[^<>()]*>)?\([^()[\]]*\)|\([^()[\]]*\)|\[[^()[\]]*\]/g, m => { mixed(m.slice(m.search(/[([]/) + 1, -1), line);
    return 'x'; }); }
    mixed(l, line); }
});
function mixed(text: string, line: string) {
  for (const part of text.split(/[;,{}]|&&|\|\||[^<>!=]=(?!=)/)) {
    const shift = />>|<</.test(part), bit = /[^&]&[^&]|[^|]\|[^|]|\^/.test(part), sum = /\w\s*[-+*/%]\s*\w/.test(part);
    if (shift && (bit || sum) || bit && sum) throw new Error(`brackets: ${part.trim()} in ${line.trim().slice(0, 200)}`);
  }
}
