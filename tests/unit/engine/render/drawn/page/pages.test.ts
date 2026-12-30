import { describe, it, expect } from 'vitest';
import { whole, hash, drawn, sheets } from '../art';
import type { DrawingsMeta } from '../../../../../../src/engine/render/drawn/lines/variation';
import type { InkLayer } from '../../../../../../src/engine/render/drawn/sheets/layers';
import type { ObsState } from '../../../../../../src/makers/cosmos/galaxy/obs';
import { scenarioState } from '../../../run/config/scenario-state';
import { pageAsk, openedAs, presetOf, settled, pageFraming } from '../../../../../../src/engine/render/drawn/lines/page/index';
import { presetParams, PRESETS } from '../../../../../../src/engine/render/drawn/sheets/presets';
import { pageOverrides } from '../../../../../../src/engine/render/drawn/sheets/page-overrides';
import { cameraOf } from '../../../../../../src/engine/render/drawn/lines/camera';
import { CpuMerger } from '../../../../../../src/engine/render/drawn/sheets/merger/cpu';
import { CpuStipple } from '../../../../../../src/engine/render/drawn/sheets/marks/cpu-stipple';
import { buildScene } from '../../../../../../src/engine/render/drawn/sheets/scene';
import { CpuShellScene } from '../../../../../../src/engine/render/drawn/sheets/shells/cpu';
import { buildShellScene } from '../../../../../../src/engine/render/drawn/sheets/shells/scene';
import { ALL_SCENARIOS, findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { bindCamera } from '../../../../../../src/engine/render/camera/state';
import { skyChartCamera } from '../../../../../../src/engine/render/drawn/lines/page/camera';
import { drawnUniform } from '../../../../../../src/engine/render/drawn/records';
import { cameraEye, defaultCamera, projectPoint3DToScreen } from '../../../../../../src/engine/render/camera/flight/state';
import { PagePicture } from '../../../../../../src/engine/render/drawn/lines/page/picture';
import { inkOf, rgbOf } from '../../../../../../src/engine/render/drawn/lines/galaxy/placed';
import { PALETTES } from '../../../../../../src/engine/render/drawn/sheets/palette';
import { runName, recalled } from '../../../../../../src/engine/render/drawn/sheets/kept';
import { generateProceduralSplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { drawnScene } from '../../../../../../src/engine/render/drawn/placement/anchors';

// source: 368ede2b6~1, all page layers at seed 7 and mergers with 600 stars
const OLD_PAGES: readonly (readonly [string, number])[] = [
  ['Grand design', 1167087498],
  ['Hand-drawn arms', 4195974123],
  ['Layered: spiral beside a bright star', 1159291626],
  ['Shell galaxy', 1234044105],
  ['Layered: lensed merger', 1648363638]
];
describe('its page, whole', () => {
  const none = { n: 0, src: [], vec: [] },
    full = {
      dots: whole('bitmap/dots'),
      knots: { count: 160 },
      stars: { count: 48 },
      fgstars: { count: 40 },
      cores: whole('bitmap/cores'),
      strokes: whole('bitmap/strokes'),
      penlines: whole('vector/penlines'),
      vectors: {
        ...Object.fromEntries(['arms', 'whole', 'env', 'rings', 'bars', 'penlines', 'companions', 'sstars'].map(n => [n, whole(`vector/${n}`)])),
        arcs: none,
        shells: none,
        trails: none,
        misc: none } } satisfies DrawingsMeta,
    still = () => new Promise(r => setTimeout(r));
  const flat = (l: readonly InkLayer[]) => hash(l.flatMap(q => q.kind === 'sprites' ? q.instances.flatMap(i => [i.x,
    i.y, i.layer, i.alpha, ...i.m]) : q.kind === 'capsules' ? [...q.caps.subarray(0, 8 * q.count)] : [...q.segs])),
    ask = (id: string, more: object = {}, drawn: ObsState['drawn'] = { mode: 'ink' }) => {
      const { params, obs } = scenarioState(800, 800, id);
      return pageAsk({ ...params, ...more }, { ...obs, drawn: openedAs(drawn, id) });
    };
  it('gives the old numbers of its galaxies, its stars beside them, its shells and its mergers', async () => {
    for (const [name, old] of OLD_PAGES) {
      await still();
      const P = { ...presetParams(name, 7, pageOverrides(name)), mStars: 600 }, home = { ...cameraOf(P), w: P.winding } as never, lens = P.lensOn ? { lens: { home } } : {};
      let layers: readonly InkLayer[];
      if (P.merger) layers = new CpuMerger({ ...P }, full, lens).view(1, 1).layers; else {
        const s = new CpuStipple(buildScene(P, full, { home, ...lens }));
        layers = s.view(cameraOf(P, 1)).layers;
        if (P.shellsOn) layers = [...layers, ...new CpuShellScene(buildShellScene(P, full, s.scene.variation)).view(1, cameraOf(P, 1)).layers];
      }
      expect(flat(layers), name).toBe(old);
    }
  });
  it('has a page for each of its 45 presets, and opens our scene of that name with it and our seed', () => {
    const known = ALL_SCENARIOS.filter(s => presetOf(s.id) !== undefined); expect(new Set(known.map(s => presetOf(s.id))).size).toBe(Object.keys(PRESETS).length);
    for (const s of known) {
      const name = presetOf(s.id)!, { P } = ask(s.id)!, want = { ...presetParams(name, s.params.seed >>> 0, pageOverrides(name)), incl: s.camera.inclDeg, az: s.camera.azDeg, pa: s.camera.paDeg };
      expect(P, s.id).toEqual(name === 'Hand-drawn arms' ? { ...want, armStyle: 'drawn' } : want);
    }
    expect(settled(openedAs({ mode: 'ink' }, 'plates_slipped')).slip).toBe(true);
    expect(settled(openedAs({ mode: 'ink' }, 'hand_drawn_arms')).sketch).toBe('arms');
    expect(settled(openedAs({ mode: 'ink', slip: false }, 'plates_slipped')).slip).toBe(false);
    expect(settled(openedAs(openedAs({ mode: 'ink' }, 'plates_slipped'), 'spiral')).slip).toBe(false);
  });
  it('follows what the visitor changes, and stays away where this engine\'s own galaxy is drawn', () => {
    expect(ask('spiral', { arms: 4, pitchDeg: 25 })!.P).toMatchObject({ arms: 4, pitch: 25 });
    expect(ask('antennae_merger', { mStage: 1.7 })!.P).toMatchObject({ merger: 1, mStage: 1.7, mRatio: 1 });
    expect(ask('spiral', { bulge: 1, sersicN: 4 })!.P).toMatchObject({ arms: 0, lines: 0, sersicN: 4 });
    expect(ask('spiral', {}, { mode: 'ink', dots: 'light' })).toBeUndefined();
    expect(ask('spiral', {}, { mode: 'oil' })).toBeUndefined();
    expect(openedAs({ mode: 'ink', dots: 'first', scene: 'spiral' }, 'jellyfish_rps')).toEqual({ mode: 'ink' });
    const { params, obs } = scenarioState(800, 800, 'spiral');
    expect(pageAsk(params, { ...obs, drawn: { mode: 'ink' } })).toBeUndefined();
  });
  it('opens a scene as large on the sheet as it was, a ring by the page\'s own radius, and leaves the photograph and the paints their own camera', () => {
    for (const s of ALL_SCENARIOS.filter(s => presetOf(s.id) !== undefined)) for (const [w, h] of [[960, 600], [600, 900]] as const) {
      const at = (drawn?: ObsState['drawn']) => {
        const { params, obs, camera } = scenarioState(w, h, s.id);
        obs.drawn = drawn && openedAs(drawn, s.id);
        const c = { ...camera, deviceId: undefined, sensorShortMm: undefined, focalLength_mm: undefined, orbitDistance: undefined, digitalZoom: 1, zoom: s.camera.zoom };
        pageFraming(c, obs, params);
        const z = c.zoom;
        bindCamera(c, params, obs);
        return { z, c, obs, params };
      };
      expect(at().z).toBe(s.camera.zoom);
      expect(at({ mode: 'oil' }).z).toBe(s.camera.zoom);
      const { c, obs, params } = at({ mode: 'ink' }), page = pageAsk(params, obs)!, { cam } = skyChartCamera(drawnUniform(c, { mode: 'ink' }, w, h, 0, 0, 512), w, h, Math.hypot(...cameraEye(c)));
      expect(page.k * cam.zoom, s.id).toBeCloseTo(1, 2);
    }
  });
  it('hangs its marks where the page had them, in the disc, so that they turn with it', () => {
    const W = 800,
      c = defaultCamera(W, W),
      page = ask('spiral')!,
      eye = { ...c, inclDeg: 30, azDeg: 25, paDeg: 40 },
      far = Math.hypot(...cameraEye(eye)),
      { cam } = skyChartCamera(drawnUniform(eye, { mode: 'ink' }, W, W, 0, 0, 512), W, W, far),
      made = new PagePicture(page, sheets, [], cam),
      old = made.layers(cam, 1),
      p = made.view(cam, [0, 0], far),
      dots = old.layers.flatMap(l => l.kind === 'sprites' && l.atlas === 'dots' && old.depths.has(l) ? l.instances : []),
      loose = p.stamps.filter(q => !q.board && q.sheet === 'dots');
    expect(dots.length).toBeGreaterThan(6000);
    const on = new Set(loose.map(q => { const [x, y] = projectPoint3DToScreen(eye, ...q.at)!; return `${Math.round(2 * x)},${Math.round(2 * y)}`; }));
    let near = 0;
    for (const q of dots) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) if (on.has(`${Math.round(2 * (W - q.x)) + i!},${Math.round(2 * q.y) + j!}`)) { near++;
    break; }
    expect(near / dots.length).toBeGreaterThan(.99);
    expect(new PagePicture(ask('barred')!, sheets, [], cam).view(cam, [0, 0], far).stamps.some(q => q.board === true && q.grow < 0)).toBe(true);
    expect(loose.filter(q => Math.abs(q.at[2]) < .5).length / loose.length).toBeGreaterThan(.9);
    expect(p.quads!.length).toBeGreaterThan(300);
    expect(p.quads!.every(q => !q.board && q.p.every(v => Math.abs(v[2]) < 1e-6))).toBe(true);
  });
  it('prints each group of stars in its own ink where the page had it so, and in the key ink else', () => {
    const eye = { incl: 30, az: 0, pa: 0, winding: 1 as const, zoom: 1 },
      inks = (id: string, drawn?: ObsState['drawn']) => {
        const page = ask(id, {}, drawn)!, p = new PagePicture(page, sheets, [], eye).view(eye, [0, 0], 1e4);
        return { page, own: p.stamps.map(q => q.own) };
      },
      light = inks('stellar_populations'),
      dark = inks('stellar_populations', { mode: 'chalk' });
    expect(light.page.inks).toBe('light');
    expect(dark.page.inks).toBe('dark');
    expect(new Set(light.own).size).toBeGreaterThan(8);
    expect(light.own).toContain(inkOf(PALETTES.light.hii));
    expect(dark.own).toContain(inkOf(PALETTES.dark.hii));
    expect(new Set(inks('spiral').own)).toEqual(new Set([undefined]));
    expect(new Set(inks('stellar_populations', { mode: 'ink', colour: false }).own)).toEqual(new Set([undefined]));
    expect(settled(openedAs({ mode: 'ink' }, 'stellar_populations')).colour).toBe(true);
    for (const c of Object.values(PALETTES.light.ramp)) rgbOf(inkOf(c)).forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 2));
    expect(Math.fround(inkOf([1, 1, 1]))).toBe(inkOf([1, 1, 1]));
  });
  it('takes the end of a run that was made before for the same merger only', async () => {
    const P = { ...ask('antennae_merger')!.P, mStars: 500 },
      made = new CpuMerger({ ...P }, full);
    await still();
    const ends = [made.stars.chosen, made.stars.horizon],
      step = Math.max(...ends.map(e => Math.max(...e.map(Math.abs)))) / 32767,
      n = made.stars.n,
      all = Int16Array.from(ends.flatMap(e => Array.from({ length: 3 * n }, (_, i) => Math.round(e[4 * Math.floor(i / 3) + i % 3]! / step)))),
      index = { [runName(P)]: { at: 0, stars: n, step } },
      kept = recalled(P, index, all)!;
    expect(recalled({ ...P, mStage: 1 }, index, all)).toBeUndefined();
    const again = new CpuMerger({ ...P }, full, {}, undefined, kept), a = made.view(1, 1).layers, b = again.view(1, 1).layers;
    expect(again.stars.ran).toBe(false);
    const dots = (l: readonly InkLayer[]) => l.reduce((m, q) => m + (q.kind === 'sprites' ? q.instances.length : 0), 0);
    expect(Math.abs(dots(a) / dots(b) - 1)).toBeLessThan(.01);
    again.view(1, 1.5);
    expect(again.stars.ran).toBe(true);
  });
  it(
    'has its kept mergers beside its sheets, one for each merger of our scenes',
    () => {
      const index = drawn('mergers');
      for (const s of ALL_SCENARIOS) { const P = presetOf(s.id) !== undefined && ask(s.id)!.P; if (P && P.merger) expect(index[runName(P)], s.id).toBeDefined(); }
    }
  );
  it('gives a disc a star field that follows the number of its stars', () => {
    const g = generateProceduralSplats(findScenario('spiral').params),
      A = drawnScene(g, 160000, 256, 160, sheets).anchors,
      r = Array.from({ length: A.n }, (_, i) => Math.hypot(A.x[i]!, A.y[i]!)),
      part = (of: number[]) => of.filter(v => v > 2).length / of.length;
    expect(part(r)).toBeLessThan(.15);
    const field = r.filter((_, i) => A.stands![i]);
    expect(field.length).toBeGreaterThan(6500);
    expect(part(field)).toBeGreaterThan(.27);
    expect(part(field)).toBeLessThan(.4);
  });
});
