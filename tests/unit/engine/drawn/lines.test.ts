/** The first engine's line work: its text gives its old numbers, and on this engine's galaxy it lies where our arms, bar, jet and streams are. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { curves } from '../../../../src/engine/drawn/lines/curves';
import { dustLanes } from '../../../../src/engine/drawn/lines/galaxy/lanes';
import { ringROf, withDefaults, type Params } from '../../../../src/engine/drawn/lines/params';
import { firstParams, firstScene, firstVariation, FirstSky, standsBack, type FirstSheets } from '../../../../src/engine/drawn/lines/galaxy/scene';
import { viewDesc, type Camera } from '../../../../src/engine/drawn/lines/camera';
import { coreInstances, describeParts, vectorRows } from '../../../../src/engine/drawn/lines/parts';
import { dotWidth, firstDot, firstDots } from '../../../../src/engine/drawn/lines/dots';
import { TEAR, sceneLines, stretchThin, torn } from '../../../../src/engine/drawn/lines/galaxy/tide';
import { CpuShells, limbAlphas } from '../../../../src/engine/drawn/lines/galaxy/shells';
import { ownCatalogue, skyItems } from '../../../../src/engine/drawn/lines/sky/index';
import { eyeOf, skyMarks, type Eye } from '../../../../src/engine/drawn/lines/sky/marks';
import { lensAsk } from '../../../../src/engine/drawn/lines/sky/lens-ask';
import { openedAs, pageAsk, pageFraming, presetOf, settled } from '../../../../src/engine/drawn/lines/page/index';
import { PRESETS, presetParams } from '../../../../src/engine/drawn/sheets/presets';
import { pageOverrides } from '../../../../src/engine/drawn/sheets/page-overrides';
import { CpuMerger } from '../../../../src/engine/drawn/sheets/merger/cpu';
import { CpuShellScene } from '../../../../src/engine/drawn/sheets/shells/cpu';
import { buildShellScene } from '../../../../src/engine/drawn/sheets/shells/scene';
import { recalled, runName } from '../../../../src/engine/drawn/sheets/kept';
import { cameraOf } from '../../../../src/engine/drawn/lines/camera';
import { inkOf, rgbOf } from '../../../../src/engine/drawn/lines/galaxy/placed';
import { PALETTES } from '../../../../src/engine/drawn/sheets/palette';
import { pageCamera } from '../../../../src/engine/drawn/lines/page/camera';
import { PagePicture } from '../../../../src/engine/drawn/lines/page/picture';
import { CpuStipple } from '../../../../src/engine/drawn/sheets/marks/cpu-stipple';
import { buildScene } from '../../../../src/engine/drawn/sheets/scene';
import type { InkLayer } from '../../../../src/engine/drawn/sheets/layers';
import type { ObsState } from '../../../../src/makers/galaxy/types';
import { packNoise } from '../../../../src/engine/drawn/lines/noise';
import { trailLine } from '../../../../src/engine/drawn/lines/sky/lens-marks';
import { makeVariation, type DrawingsMeta } from '../../../../src/engine/drawn/lines/variation';
import { allRibbons, beadKey, beaded, beads, hatchRows, limbsOf, linesOf, repeats, ribbonRows } from '../../../../src/engine/drawn/marks/ribbon';
import { drawnScene } from '../../../../src/engine/drawn/placement/anchors';
import { drawPoints, inclKeep, penOf, type Drawings } from '../../../../src/engine/drawn/draw';
import { InkPage } from '../../../../src/engine/drawn/page/index';
import { SLIPPED } from '../../../../src/engine/drawn/lines/galaxy/plates';
import { MODES, compose } from '../../../../src/engine/drawn/marks/paper';
import { drawnShader, drawnUniform } from '../../../../src/engine/drawn/paint/stage';
import { defaultParams, generateProceduralSplats } from '../../../../src/makers/galaxy/presets/procedural/index';
import { ALL_SCENARIOS, findScenario } from '../../../../src/makers/galaxy/presets/index';
import { bindCamera } from '../../../../src/engine/camera/state';
import { scenarioState } from '../config/scenario-state';
import { evalYoungMidplaneZ, spiralArmAngleAtR } from '../../../../src/makers/galaxy/subsystems/galaxy-field';
import { cameraEye, defaultCamera, projectPoint3DToScreen } from '../../../../src/core/camera/state';

const read = (f: string) => JSON.parse(readFileSync(new URL("../../../../" + f, import.meta.url), 'utf8')), drawn = (n: string) => read(`public/drawn/${n}.json`), whole = (n: string) => read(`assets/drawings/${n}.json`);
const sheets = { strokes: drawn('strokes'), penlines: drawn('penlines'), dots: firstDots(drawn('dots')), cores: drawn('cores'), sketches: drawn('sketches') } as FirstSheets;

describe('the text of the first engine', () => {
  const strokes = whole('bitmap/strokes'), pens = whole('vector/penlines'), meta = { dots: whole('bitmap/dots'), knots: { count: whole('bitmap/knots').n }, stars: { count: whole('bitmap/stars').n }, cores: whole('bitmap/cores'), strokes, penlines: pens };
  const PAGE = { strokesAuto: 1, lineWorld: 1, dustAuto: 1, armsAuto: 1, discAuto: 1, barEnds: 1, barAuto: 1, dynAuto: 1, spiralLit: 1, mergerLit: 1 };
  const hash = (xs: number[]) => { let h = 2166136261; for (const v of new Uint32Array(Float32Array.from(xs).buffer)) h = Math.imul(h ^ v, 16777619) >>> 0; return h; };
  // From its own tree at 368ede2b6~1, the same input: every bit of every stroke, hatch and lane.
  const OLD: Record<string, { ask: Partial<Params>; incl: number; roles: Record<string, number>; curves: number; hatches: number; lanes: number }> = {
    plain: { ask: {}, incl: 30, roles: {arm: 2, 'spur': 1}, curves: 102656433, hatches: 26, lanes: 784514402 },
    page: { ask: PAGE, incl: 30, roles: {arm: 2, 'arm-fibre': 10, 'spur': 1, 'lane-ring': 4, 'dust-wisp': 9}, curves: 3665478215, hatches: 40, lanes: 3120588329 },
    barred: { ask: { ...PAGE, seed: 11, bar: .8, barStyle: 'ribbon', ring: .5, ringStyle: 'ribbon', dustLines: .6 }, incl: 20, roles: {arm: 2, 'arm-fibre': 9, 'spur': 2, 'ring': 1, 'bar': 1, 'lane-ring': 5, 'dust-wisp': 9}, curves: 527466355, hatches: 186, lanes: 2438368356 },
    edge: { ask: { ...PAGE, seed: 5, dust: .6, dustLines: .5 }, incl: 88, roles: {arm: 2, 'arm-fibre': 8, 'spur': 1, 'lane-ring': 8, 'dust-wisp': 12, 'edge-on': 1}, curves: 3298998821, hatches: 98, lanes: 3477256228 },
    flocculent: { ask: { ...PAGE, seed: 9, flocc: .7, arms: 4 }, incl: 10, roles: {'arm-piece': 14, 'arm-fibre': 17, 'spur': 2, 'lane-ring': 5, 'dust-wisp': 18}, curves: 2416261639, hatches: 73, lanes: 910279606 },
    torn: { ask: { ...PAGE, seed: 3, jet: .8, streams: .9, tail: .7, outline: .4 }, incl: 50, roles: {arm: 2, 'arm-fibre': 10, 'spur': 2, 'lane-ring': 5, 'dust-wisp': 9, 'outline': 2, 'jet': 38, 'stream': 14, 'tail': 10}, curves: 2060211787, hatches: 63, lanes: 1209390607 },
  };
  for (const [n, old] of Object.entries(OLD)) it(`gives the old numbers: ${n}`, () => {
    const P = withDefaults(old.ask), V = makeVariation(P, meta), C = curves(P, V, strokes, old.incl), L = dustLanes(P, V, pens, old.incl), roles: Record<string, number> = {}; for (const c of C) roles[c.role] = (roles[c.role] ?? 0) + 1;
    expect(roles).toEqual(old.roles); expect(L.hatches.length).toBe(old.hatches);
    expect(hash(C.flatMap(c => [c.w, c.k, c.a, +c.taper, +c.stretch, +c.edgeAlpha, ...c.pts.flat()]))).toBe(old.curves);
    expect(hash([...L.hatches.flatMap(h => [...h.a, ...h.b, h.offN, h.offY, h.offF, h.dAng, h.len, h.tile]), ...L.pts.flat(), ...L.lines.flat(2), L.laneR])).toBe(old.lanes);
  });
});

const none = { cellW: 1, cellH: 1, count: 0, levels: [] };
/** A page that keeps where lines were laid. */
class Seen extends InkPage { lines: { x: number; y: number; long: number }[] = []; override stroke(s: { x: Float32Array; y: Float32Array }) { this.lines.push({ x: (s.x[0]! + s.x[1]!) / 2, y: (s.y[0]! + s.y[1]!) / 2, long: Math.hypot(s.x[1]! - s.x[0]!, s.y[1]! - s.y[0]!) }); } override ribbon() {} override stamp() {} override blot() {} }

describe('the owner\'s drawings, placed', () => {
  // From the old tree, as above: which drawings are laid, their matrices, and the core.
  const all = Object.fromEntries(['arms', 'whole', 'env', 'rings', 'bars', 'arcs', 'shells', 'trails', 'penlines', 'companions', 'misc', 'sstars'].map(n => [n, whole(`vector/${n}`)])), meta = { dots: whole('bitmap/dots'), knots: { count: whole('bitmap/knots').n }, stars: { count: whole('bitmap/stars').n }, cores: whole('bitmap/cores'), strokes: whole('bitmap/strokes'), penlines: all.penlines, vectors: all };
  const OLD: [string, Partial<Params>, Camera, string, number][] = [
    ['drawn arms', { armStyle: 'drawn', arms: 3, pitch: 14, seed: 2 }, { incl: 30, az: 40, pa: 20, winding: 1, zoom: 1 }, 'arms,arms,arms,rings,rings', 1450980923],
    ['bar and ring', { seed: 11, bar: .8, ring: .5, nuclear: 1 }, { incl: 50, az: 10, pa: 0, winding: -1, zoom: 2 }, 'rings,rings,rings,bars', 3315367733],
    ['whole', { seed: 4, whole: 1, envelope: 1 }, { incl: 20, az: 0, pa: 5, winding: 1, zoom: 1.3 }, 'whole,env,rings,rings', 3832716351],
    ['edge on', { seed: 9, whole: 1, dust: .5 }, { incl: 85, az: 70, pa: 30, winding: 1, zoom: 1 }, 'whole,rings', 206396753],
    ['elliptical', { seed: 8, whole: 1, envelope: 1, bulge: 1, arms: 0 }, { incl: 60, az: 0, pa: 45, winding: 1, zoom: 1 }, 'whole,env', 2394590941],
    ['flat', { seed: 11, bar: .8, ring: .5, armStyle: 'drawn' }, { incl: 0, az: 0, pa: 0, winding: 1, zoom: 1 / 84 }, 'arms,arms,rings,rings,rings,bars', 4074661001],
  ];
  const hash = (xs: number[]) => { let h = 2166136261; for (const v of new Uint32Array(Float32Array.from(xs).buffer)) h = Math.imul(h ^ v, 16777619) >>> 0; return h; };
  for (const [n, ask, cam, atlas, at] of OLD) it(`gives the old numbers: ${n}`, () => { const P = withDefaults(ask), V = makeVariation(P, meta), parts = describeParts(P, V, meta, cam.incl), rows = vectorRows(P, V, meta, parts, cam), core = coreInstances(P, meta, cam, null, parts.picks.nuclear); expect(rows.map(r => r.atlas).join()).toBe(atlas); expect(hash([...rows.flatMap(r => [r.tile, r.x, r.y, ...r.m, r.ps, r.warp?.dk ?? 0, +!!r.warp?.flip]), ...core.flatMap(c => [c.x, c.y, c.layer, c.alpha, ...c.m])])).toBe(at); });
  it('lays the bar along our bar, the ring at our ring, and leaves a drawn arm unbent', () => {
    const p = { seed: 4, bar: .8, barLen: .7, barAngleDeg: 40, ring: .6, ringR: 1.6, winding: -1 as const }, ctx = generateProceduralSplats(defaultParams(p)).structureCtx, f = firstScene(ctx, sheets), base = f.placed.pens.filter(q => q.group === 'base'), R = base.map(q => Math.hypot(q.a[0], q.a[1])); expect(base.length).toBeGreaterThan(20); expect(f.placed.stamps.filter(q => q.sheet === 'cores')).toHaveLength(1);
    let xx = 0, xy = 0, yy = 0; for (const q of base) if (Math.hypot(q.a[0], q.a[1]) < .75) { xx += q.a[0] ** 2; xy += q.a[0] * q.a[1]; yy += q.a[1] ** 2; } expect(Math.abs(Math.sin(.5 * Math.atan2(2 * xy, xx - yy) - ctx.barAngleRad))).toBeLessThan(.25);
    const P = firstParams(ctx); expect(ringROf(P)).toBeGreaterThan(.7); expect(R.concat(f.placed.stamps.filter(q => q.group === 'base' && q.sheet !== 'cores').map(q => Math.hypot(q.at[0], q.at[1]))).some(r => Math.abs(r / ringROf(P) - 1) < .25)).toBe(true);
    // A drawn arm is the owner's line unbent: every length in it is the drawing's own, times one size.
    const plain = generateProceduralSplats(defaultParams({ seed: 11 })).structureCtx, g = firstScene(plain, sheets).placed.pens.filter(q => q.group === 'arms'), picks = describeParts({ ...firstParams(plain), armStyle: 'drawn' }, firstVariation(plain, firstParams(plain), sheets), meta, 0).picks.arms, drawn = picks.flatMap(t => sheets.sketches.arms.vec[t]!.l.flatMap(l => Array.from({ length: l.length / 2 - 1 }, (_, i) => Math.hypot(l[2 * i + 2]! - l[2 * i]!, l[2 * i + 3]! - l[2 * i + 1]!) * 2 * 2.6 / .95)));
    expect(g.length).toBe(drawn.length); expect(g.length).toBeGreaterThan(20); g.forEach((q, i) => expect(Math.abs(Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1]) - drawn[i]!)).toBeLessThan(1e-4));
  }, 60000);
  it('flattens what faces the reader never past its own roundness, and keeps old light rules', () => { expect(inclKeep(1)).toBeCloseTo(1, 4); expect(-2.5 * Math.log10(inclKeep(0))).toBeCloseTo(.96, 1); });
});

describe('on this engine\'s galaxy', () => {
  const make = (p: object) => { const ctx = generateProceduralSplats(defaultParams(p)).structureCtx; return { ctx, f: firstScene(ctx, sheets) }; };
  it('lays the long stroke of each arm on our arm, also in a barred galaxy that winds the other way', () => {
    for (const p of [{ seed: 11 }, { seed: 4, bar: .8, barLen: .7, barAngleDeg: 40, winding: -1 }]) { const { ctx, f } = make(p), arms = f.ribbons.filter(r => r.role === 'arm'); expect(arms.length).toBe(ctx.params.flocc > .3 ? 0 : Math.min(ctx.params.arms, ctx.arms.length));
      arms.forEach((r, k) => { for (let i = 0; i < r.at.length; i += 30) { const [x, y, z] = r.at.subarray(i, i + 3) as unknown as [number, number, number], R = Math.hypot(x, y), a = Math.atan2(y, x) - spiralArmAngleAtR(ctx, k, R); expect(Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))).toBeLessThan(1e-3); expect(z).toBeCloseTo(evalYoungMidplaneZ(ctx, R, Math.atan2(y, x), x, y), 4); } }); }
  }, 60000);
  it('draws jet, streams and tail only where the record has them, and none of the disc for a torn galaxy', () => { const roles = (p: object) => new Set(make(p).f.ribbons.map(r => r.role)), plain = roles({ seed: 5 }), all = roles({ seed: 5, jetStrength: .7, streamStrength: .7, outerTail: .6 }); for (const r of ['jet', 'stream', 'tail'] as const) { expect(plain.has(r)).toBe(false); expect(all.has(r)).toBe(true); } }, 60000);
  const { f } = make({ seed: 11 });
  it('keeps some dots away from its lanes, not all, and none far off', () => { const g = f.gaps, [x, y] = g.points[Math.floor(g.points.length / 2)]!; let n = 0; for (let i = 0; i < 1000; i++) n += Number(standsBack(g, x, y, i * 7919)); expect(n / 1000).toBeGreaterThan(.55); expect(n / 1000).toBeLessThan(.97); expect(standsBack(g, 9, 9, 3)).toBe(false); });
  it('packs ribbons, beads and hatches; a beaded row is laid as beads and not twice', () => {
    const list = allRibbons(f), m = sheets.strokes, k = m.kind.indexOf('beaded'), pearls = [{ ...list[0]!, k, stretch: false }], rows = ribbonRows(list, m); expect(rows.length % 24).toBe(0); expect(rows.every(Number.isFinite)).toBe(true); expect(hatchRows(f.hatches, sheets.penlines).length).toBeGreaterThan(24 * f.hatches.length);
    expect(beaded(pearls[0]!, m)).toBe(true); expect(ribbonRows(pearls, m).length).toBe(0); const few = beads(pearls, m, 60), many = beads(pearls, m, 400); expect(few.length).toBeGreaterThanOrEqual(m.pieces[k]!.length); expect(many.length).toBeGreaterThan(few.length); expect(beadKey(pearls, m, 60)).not.toBe(beadKey(pearls, m, 400)); for (const b of few) expect(b.tile).toBeLessThan(638);
    expect(repeats(100, 40, m)).toBe(1); expect(repeats(512 * 40 / 64 * 1.4 * 3, 40, m)).toBe(3);
  });
  it('is the default of ink and chalk alone', () => { expect(['ink', 'chalk', 'pencil', 'observer'].map(m => linesOf(m))).toEqual(['scans', 'scans', 'grown', 'grown']); expect(linesOf('ink', 'grown')).toBe('grown'); });
  it('places its lines on the page as the card does, hatches at their size, and a disc on edge as a thin one', () => {
    const W = 900, H = 700, D = { dots: { ...none, fill: [1] }, stars: none, first: { strokes: { ...none, meta: sheets.strokes }, pieces: none, knots: none, cores: none, sparks: none, penlines: sheets.penlines } } as unknown as Drawings, scene = drawnScene(generateProceduralSplats(defaultParams({ seed: 11 })), 2000, 256, 160, sheets);
    for (const incl of [30, 88]) { const cam = { ...defaultCamera(W, H), inclDeg: incl, azDeg: 33, paDeg: 20 }, page = new Seen(W, H), u = drawnUniform(cam, { mode: 'ink' }, W, H, 10, 5, 512); drawPoints(page, (x, y, z) => projectPoint3DToScreen(cam, x, y, z), u[24]!, { ...scene, strands: [] }, new Float32Array(W * H), D, { mode: MODES.ink, pen: penOf(H), colour: false, own: 1, wobble: 1 });
      expect(page.lines.length).toBeGreaterThan(20); const px = u[15]! / u[24]!, far = page.lines.map(l => l.long).sort((a, b) => a - b).at(-1)!; expect(far).toBeGreaterThan(2 * px / 84); expect(far).toBeLessThan(40 * px / 84);
      if (incl === 88) { const [cx, cy] = projectPoint3DToScreen(cam, 0, 0, 0)!, n = [u[2]!, u[6]!], l = Math.hypot(...n), off = page.lines.map(q => Math.abs((q.x - cx) * n[0]! + (q.y - cy) * n[1]!) / l); expect(Math.max(...off)).toBeLessThan(.35 * px); } }
  }, 60000);
});

describe('what stands beside and before a galaxy', () => {
  const make = (p: object) => { const g = generateProceduralSplats(defaultParams(p)); return { g, f: firstScene(g.structureCtx, sheets) }; };
  it('draws each small galaxy the record has where its stars are, and none it has not', async () => {
    expect(make({ seed: 7, companions: 0 }).f.placed.pens.some(q => q.least < 0)).toBe(false); await new Promise(r => setTimeout(r)); const { g, f } = make({ seed: 7, companions: .9 }), at = new Map(f.placed.pens.concat(f.placed.stamps as never).filter(q => q.least < 0).map(q => [q.centre.join(), q])); expect(at.size).toBe(3);
    for (const q of at.values()) { let n = 0; for (let i = 0; i < g.count; i++) n += Number(Math.hypot(g.splats[16 * i]! - q.centre[0], g.splats[16 * i + 1]! - q.centre[1], g.splats[16 * i + 2]! - q.centre[2]) < .5); expect(n).toBeGreaterThan(20); expect(Math.hypot(...q.normal)).toBeCloseTo(1, 4); }
  }, 180000);
  it('lays strokes along our shells, darkest where the eye grazes them', () => {
    expect(make({ seed: 7 }).f.ribbons.some(r => r.role === 'shell')).toBe(false); const { f } = make({ seed: 7, arms: 0, bulge: 1, tidalShells: 1, shellTime: 68 }), edge = f.ribbons.filter(r => r.role === 'shell'); const dots = f.placed.stamps.filter(q => q.group === 'base' && !q.board && q.wide > 0 && !q.grow); expect(dots).toHaveLength(6000); const far = dots.map(q => Math.hypot(...q.at)); expect(Math.max(...far)).toBeLessThan(6); expect(far.filter(r => r > 1).length).toBeGreaterThan(3000); expect(edge.length).toBeGreaterThan(15); expect(edge.length % 4).toBe(0); expect(edge.filter(r => r.limb).length).toBe(edge.length * 3 / 4);
    const list = allRibbons(f), rows = ribbonRows(list, sheets.strokes), limbs = limbsOf(list, sheets.strokes, rows)!, face = limbs.seen([0, 0, 1])!; expect(limbs.seen([0, 0, 1])).toBeUndefined(); const tipped = Float32Array.from(face.rows), side = limbs.seen([1, 0, 0])!; expect(side.rows).not.toEqual(tipped); expect(side.at + side.rows.byteLength).toBeLessThanOrEqual(rows.byteLength);
    // Only the strength of a piece changes.
    for (let i = 0; i < side.rows.length; i++) if (i % 24 !== 15) expect(side.rows[i]).toBe(rows[side.at / 4 + i]); const pts = edge.find(r => r.limb)!.limb!.pts; expect(Math.max(...limbAlphas(pts, [0, 0, 1]))).toBeLessThanOrEqual(1);
  }, 60000);
  it('draws a trail and cosmic rays once a scene, on the page and not in the sky', () => {
    const scene = drawnScene(generateProceduralSplats(findScenario('antennae_merger').params), 500, 32, 16, sheets), page = scene.first!.placed.stamps.filter(q => q.board === 'page'), seed = findScenario('antennae_merger').params.seed >>> 0; expect(page.filter(q => q.group === 'trail').length).toBeGreaterThan(200); expect(page.length).toBeLessThan(3000);
    const line = trailLine(seed), n = [-Math.sin(line.angle), Math.cos(line.angle)]; for (const q of page.filter(q => q.group === 'trail')) { expect(q.centre[0]).toBeCloseTo(line.at[0], 6); const off = q.at[0] * n[0]! + q.at[1] * n[1]!; expect(off > -2 && off < 15).toBe(true); }
  }, 60000);
});

/** Its page's flags, and three of its lens scenes with the numbers of the old tree (368ede2b6~1) for seed 7 from 70 degrees. */
const PAGE_ON = { dustAuto: 1, bulgeAuto: 1, starsAuto: 1, cosmicAuto: 1, strokesAuto: 1, lineWorld: 1, thinAuto: 1, armsAuto: 1, skyAuto: 1, lensAuto: 1, skyLit: 1, dynAuto: 1, orbitAuto: 1, discAuto: 1, barAuto: 1, barEnds: 1, typeAuto: 1, spiralLit: 1, mergerLit: 1, popAuto: 1, depthAuto: 1, lensLock: 2, occlAuto: 1, coreAuto: 1, mergeAuto: 1, shellAuto: 1, lensField: 1, nbody: 1, bubbles: 0 };
const OLD_LENSES = [
  [{ bulgeFlat: .85, sersicN: 4, re: 1, lensSrc: 0, lensShear: .02, lensR: 1.3, lensQ: .85, lensCore: .04, lensSize: .05, lensStars: 2500 }, 2662444720, 3216340241],
  [{ bulgeFlat: .7, sersicN: 4, re: 1, lensSource: 'quasar', lensSrc: .05, lensSrcA: 40, lensShear: .03, lensR: 1.3, lensQ: .7, lensCore: .03, lensSize: .05, lensStars: 2500 }, 3940983227, 2231769759],
  [{ bulgeFlat: .8, sersicN: 4, re: .6, lensSource: 'drawing', lensSrc: .3, lensSrcA: 50, lensShear: .05, lensR: 1.45, lensSize: .4, lensStars: 4200, field: .5 }, 2113915927, 4099541643],
] as const;
describe('the first engine\'s stars and sky', () => {
  const vectors = Object.fromEntries(['arms', 'whole', 'env', 'companions', 'sstars'].map(n => [n, whole(`vector/${n}`)])), meta = { dots: whole('bitmap/dots'), knots: { count: whole('bitmap/knots').n }, stars: { count: whole('bitmap/stars').n }, cores: whole('bitmap/cores'), strokes: whole('bitmap/strokes'), vectors } as unknown as DrawingsMeta;
  const hash = (xs: number[]) => { let h = 2166136261; for (const v of new Uint32Array(Float32Array.from(xs).buffer)) h = Math.imul(h ^ v, 16777619) >>> 0; return h; };
  it('gives the old numbers of the shells\' stars', () => { const s = new CpuShells({ seed: 474, shellTime: 68, shellStars: 6000, shellAxis: 28, auto: 1 }); s.run(); expect(s.arcs).toHaveLength(7); expect(hash([...s.xs])).toBe(4058315770); }, 60000);
  it('gives the old numbers of its deep field in the old camera', () => {
    const f = Math.fround; for (const [seed, field, bulge, incl, az, pa, zoom, dots, at] of [[7, .3, .2, 30, 0, 20, 1, 195, 589766968], [11, 1, 1, 80, 50, 0, 1, 804, 2285317032], [474, .5, .1, 60, 200, 30, 2, 158, 3696730727]] as const) {
      const P = withDefaults({ seed, field, fgstars: .3, bulge, skyAuto: 1, skyLit: 1, depthAuto: 1 }), V = makeVariation(P, meta), D = viewDesc({ incl, az, pa, winding: 1, zoom }, 0, 0, 0, .075), items = skyItems(meta), cat = ownCatalogue(P, items.length, { fgstars: 40, companions: 10 }, seed, items.map(q => q.kind));
      const turn = (x: number, y: number, z: number): [number, number, number] => { const a = f(f(x * D.cos_az!) - f(y * D.sin_az!)), b = f(f(x * D.sin_az!) + f(y * D.cos_az!)); return [a, f(f(b * D.cos_i!) - f(z * D.sin_i!)), f(f(b * D.sin_i!) + f(z * D.cos_i!))]; };
      const eye: Eye = { roll: [D.cos_pa!, D.sin_pa!], scale: D.scale!, wide: 800, high: 800, persp: true, near: p => p.k <= f(.8), turn, at(x, y, z) { const [a, b, c] = turn(x, y, z), depth = f(30 - c), k = f(30 / depth), s = f(D.scale! * k); return { q: [f(400 + f(f(f(a * D.cos_pa!) - f(b * D.sin_pa!)) * s)), f(400 + f(f(f(a * D.sin_pa!) + f(b * D.cos_pa!)) * s))], k, depth }; } };
      const M = skyMarks({ eye, cat, items, key: seed, thin: 1 + 2 * bulge, massive: bulge > .5, pool: Uint32Array.from([...V.knotPool.slice(0, 24), ...V.dotPool]), dotBase: new Float32Array(meta.dots.size.length).fill(1), wobble: 0, noise: packNoise() }); expect(M.dots.length / 5).toBe(dots); expect(hash(M.rows.flatMap(r => [...r.m, r.x, r.y]))).toBe(at); }
  }, 60000);
  it('gives the old numbers of its lens pictures: the images of every mark and the field bent round the lens', () => {
    const none = { n: 0, src: [], vec: [] }, full = { ...meta, penlines: whole('vector/penlines'), fgstars: { count: 40 }, vectors: { ...Object.fromEntries(['rings', 'bars', 'penlines'].map(n => [n, whole(`vector/${n}`)])), ...vectors, arcs: none, shells: none, trails: none, misc: none } } as unknown as DrawingsMeta;
    const flat = (l: readonly InkLayer[]) => hash(l.flatMap(q => q.kind === 'sprites' ? q.instances.flatMap(i => [i.x, i.y, i.layer, i.alpha, ...i.m]) : q.kind === 'capsules' ? [...q.caps.subarray(0, 8 * q.count)] : [...q.segs]));
    for (const [ask, lens, field] of OLD_LENSES) { const P = withDefaults({ ...PAGE_ON, arms: 0, bulge: 1, lines: 0, knots: 0, sparkle: 0, lensOn: 1, seed: 7, incl: 88, stars: 1, ...ask } as never), cam = { incl: 70, az: 12, pa: P.pa, winding: 1 as const, zoom: 1 }, v = new CpuStipple(buildScene(P, full, { lens: { home: { incl: 88, az: 0, w: 1 } } })).view(cam); expect(flat(Object.values(v.lens!.layers).flat())).toBe(lens); expect(flat(v.skyLayers)).toBe(field); }
  }, 120000);
  it('takes our lens and our eye, and hangs the picture before the reader', () => {
    for (const [incl, az, pa] of [[40, 30, 0], [70, 200, 25], [0, 0, 0]] as const) { const cam = { ...defaultCamera(900, 600), inclDeg: incl, azDeg: az, paDeg: pa }, home = Math.hypot(...cameraEye(cam)), u = drawnUniform(cam, { mode: 'ink' }, 900, 600, 0, 0, 512), { cam: old } = pageCamera(u, 900, 600, home), D = viewDesc(old, 0, 0, 0), eye = eyeOf(u, 900, 600, home);
      for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) { const a = v[0] * D.cos_az! - v[1] * D.sin_az!, b = v[0] * D.sin_az! + v[1] * D.cos_az!, y = b * D.cos_i! - v[2] * D.sin_i!, q = eye.turn(v[0], v[1], v[2]), want = [a * D.cos_pa! - y * D.sin_pa!, a * D.sin_pa! + y * D.cos_pa!, b * D.sin_i! + v[2] * D.cos_i!]; want.forEach((x, i) => expect(q[i]).toBeCloseTo(x, 4)); } expect(old.zoom).toBeCloseTo(eye.scale / 84, 5); }
    const obs = { redshiftZ: 0, ...findScenario('einstein_lens').obsPatch } as ObsState; expect(lensAsk({ ...obs, enableLensing: false }, false)).toBeUndefined(); const { params } = scenarioState(800, 800, 'einstein_lens'), page = pageAsk(params, { ...obs, drawn: { mode: 'ink' } })!, radius = lensAsk(obs, false)!.radius, face = { incl: 35, az: 10, pa: 0, winding: 1 as const, zoom: 1 / page.k };
    const p = new PagePicture(page, sheets, [], face).view(face, [0, 0], 1e4), r = p.stamps.filter(q => q.sheet === 'dots').map(q => Math.hypot(q.at[0], q.at[1])), ring = r.filter(v => Math.abs(v / radius - 1) < .15).length; expect(page.P.lensR * page.k).toBeCloseTo(radius, 6); expect(ring).toBeGreaterThan(600); expect(r.filter(v => v < .7 * radius && v > .4 * radius).length).toBeLessThan(ring / 3); expect(p.stamps.concat(p.pens as never).every(q => q.board === true && q.normal.every(v => !v))).toBe(true);
  }, 120000);
  it('draws a lone star with its glare and nothing of a galaxy, and hangs its deep field on the page', () => {
    const g = generateProceduralSplats(findScenario('star_bright').params), s = drawnScene(g, 500, 32, 16, sheets), base = s.first!.placed.stamps.filter(q => q.group === 'base'); expect(base.length).toBeGreaterThan(6000); expect(s.strands).toHaveLength(0); expect(s.first!.ribbons).toHaveLength(0); expect([...s.back!].every(Boolean)).toBe(true); expect(s.first!.placed.pens.some(q => q.group === 'base')).toBe(true);
    const cam = { ...defaultCamera(900, 600), inclDeg: 40 }, home = Math.hypot(...cameraEye(cam)), u = drawnUniform(cam, { mode: 'ink' }, 900, 600, 0, 0, 512), eye = eyeOf(u, 900, 600, home), p = [1.3, -.7, .4] as const, [x, y] = projectPoint3DToScreen(cam, ...p)!, near = eyeOf(u, 900, 600, 29).at(...p).q; expect(near[0] * .75).toBeCloseTo(x, 3); expect(near[1] * .75).toBeCloseTo(y, 3);
    // From far off it is the first engine's camera, turned as ours: the galaxy's middle and size are the same.
    expect(home).toBeGreaterThan(30); const q = eye.at(...p).q; expect(Math.hypot(q[0] * .75 - x, q[1] * .75 - y)).toBeLessThan(.1 * Math.hypot(x - 450, y - 300));
    const sky = new FirstSky(findScenario('spiral').params, .35, sheets, []).view(eye); expect(sky.stamps.length).toBeGreaterThan(50); expect(sky.stamps.concat(sky.pens as never).every(q => q.board === 'page')).toBe(true);
  }, 60000);
});

/** Pages of the old tree (368ede2b6~1) for seed 7, every mark of every layer; mergers with 600 stars. */
const OLD_PAGES: readonly (readonly [string, number])[] = [['Grand design', 1167087498], ['Hand-drawn arms', 4195974123], ['Layered: spiral beside a bright star', 1159291626], ['Shell galaxy', 1234044105], ['Layered: lensed merger', 1648363638]];
describe('its page, whole', () => {
  const none = { n: 0, src: [], vec: [] }, full = { dots: whole('bitmap/dots'), knots: { count: 160 }, stars: { count: 48 }, fgstars: { count: 40 }, cores: whole('bitmap/cores'), strokes: whole('bitmap/strokes'), penlines: whole('vector/penlines'), vectors: { ...Object.fromEntries(['arms', 'whole', 'env', 'rings', 'bars', 'penlines', 'companions', 'sstars'].map(n => [n, whole(`vector/${n}`)])), arcs: none, shells: none, trails: none, misc: none } } as unknown as DrawingsMeta, still = () => new Promise(r => setTimeout(r));
  const hash = (xs: number[]) => { let h = 2166136261; for (const v of new Uint32Array(Float32Array.from(xs).buffer)) h = Math.imul(h ^ v, 16777619) >>> 0; return h; };
  const flat = (l: readonly InkLayer[]) => hash(l.flatMap(q => q.kind === 'sprites' ? q.instances.flatMap(i => [i.x, i.y, i.layer, i.alpha, ...i.m]) : q.kind === 'capsules' ? [...q.caps.subarray(0, 8 * q.count)] : [...q.segs])), ask = (id: string, more: object = {}, drawn: ObsState['drawn'] = { mode: 'ink' }) => { const { params, obs } = scenarioState(800, 800, id); return pageAsk({ ...params, ...more }, { ...obs, drawn: openedAs(drawn, id) }); };
  it('gives the old numbers of its galaxies, its stars beside them, its shells and its mergers', async () => {
    for (const [name, old] of OLD_PAGES) { await still(); const P = { ...presetParams(name, 7, pageOverrides(name)), mStars: 600 }, home = { ...cameraOf(P), w: P.winding } as never, lens = P.lensOn ? { lens: { home } } : {}; let layers: readonly InkLayer[]; if (P.merger) layers = new CpuMerger({ ...P }, full, lens).view(1, 1).layers; else { const s = new CpuStipple(buildScene(P, full, { home, ...lens })); layers = s.view(cameraOf(P, 1)).layers; if (P.shellsOn) layers = [...layers, ...new CpuShellScene(buildShellScene(P, full, s.scene.variation)).view(1, cameraOf(P, 1)).layers]; } expect(flat(layers), name).toBe(old); }
  }, 180000);
  it('has a page for each of its 45 presets, and opens our scene of that name with it and our seed', () => {
    const known = ALL_SCENARIOS.filter(s => presetOf(s.id) !== undefined); expect(new Set(known.map(s => presetOf(s.id))).size).toBe(Object.keys(PRESETS).length);
    for (const s of known) { const name = presetOf(s.id)!, { P } = ask(s.id)!, want = { ...presetParams(name, s.params.seed >>> 0, pageOverrides(name)), incl: s.camera.inclDeg, az: s.camera.azDeg, pa: s.camera.paDeg }; expect(P, s.id).toEqual(name === 'Hand-drawn arms' ? { ...want, armStyle: 'drawn' } : want); }
    expect(settled(openedAs({ mode: 'ink' }, 'plates_slipped')).slip).toBe(true); expect(settled(openedAs({ mode: 'ink' }, 'hand_drawn_arms')).sketch).toBe('arms'); expect(settled(openedAs({ mode: 'ink', slip: false }, 'plates_slipped')).slip).toBe(false); expect(settled(openedAs(openedAs({ mode: 'ink' }, 'plates_slipped'), 'spiral')).slip).toBe(false);
  });
  it('follows what the visitor changes, and stays away where this engine\'s own galaxy is drawn', () => {
    expect(ask('spiral', { arms: 4, pitchDeg: 25 })!.P).toMatchObject({ arms: 4, pitch: 25 }); expect(ask('antennae_merger', { mStage: 1.7 })!.P).toMatchObject({ merger: 1, mStage: 1.7, mRatio: 1 }); expect(ask('spiral', { bulge: 1, sersicN: 4 })!.P).toMatchObject({ arms: 0, lines: 0, sersicN: 4 });
    expect(ask('spiral', {}, { mode: 'ink', dots: 'light' })).toBeUndefined(); expect(ask('spiral', {}, { mode: 'oil' })).toBeUndefined(); expect(openedAs({ mode: 'ink', dots: 'first', scene: 'spiral' }, 'jellyfish_rps')).toEqual({ mode: 'ink' }); const { params, obs } = scenarioState(800, 800, 'spiral'); expect(pageAsk(params, { ...obs, drawn: { mode: 'ink' } })).toBeUndefined();
  });
  it('opens a scene as large on the sheet as it was, a ring by the page\'s own radius, and leaves the photograph and the paints their own camera', () => {
    for (const s of ALL_SCENARIOS.filter(s => presetOf(s.id) !== undefined)) for (const [w, h] of [[960, 600], [600, 900]] as const) {
      const at = (drawn?: ObsState['drawn']) => { const { params, obs, camera } = scenarioState(w, h, s.id); obs.drawn = drawn && openedAs(drawn, s.id); const c = { ...camera, deviceId: undefined, sensorShortMm: undefined, focalLength_mm: undefined, orbitDistance: undefined, digitalZoom: 1, zoom: s.camera.zoom }; pageFraming(c, obs, params); const z = c.zoom; bindCamera(c, params, obs); return { z, c, obs, params }; };
      expect(at().z).toBe(s.camera.zoom); expect(at({ mode: 'oil' }).z).toBe(s.camera.zoom); const { c, obs, params } = at({ mode: 'ink' }), page = pageAsk(params, obs)!, { cam } = pageCamera(drawnUniform(c, { mode: 'ink' }, w, h, 0, 0, 512), w, h, Math.hypot(...cameraEye(c))); expect(page.k * cam.zoom, s.id).toBeCloseTo(1, 2);
    }
  });
  it('hangs its marks where the page had them, in the disc, so that they turn with it', () => {
    const W = 800, c = defaultCamera(W, W), page = ask('spiral')!, eye = { ...c, inclDeg: 30, azDeg: 25, paDeg: 40 }, far = Math.hypot(...cameraEye(eye)), { cam } = pageCamera(drawnUniform(eye, { mode: 'ink' }, W, W, 0, 0, 512), W, W, far), made = new PagePicture(page, sheets, [], cam), old = made.layers(cam, 1), p = made.view(cam, [0, 0], far), dots = old.layers.flatMap(l => l.kind === 'sprites' && l.atlas === 'dots' && old.depths.has(l) ? l.instances : []), loose = p.stamps.filter(q => !q.board && q.sheet === 'dots');
    expect(dots.length).toBeGreaterThan(6000); const on = new Set(loose.map(q => { const [x, y] = projectPoint3DToScreen(eye, ...q.at)!; return `${Math.round(2 * x)},${Math.round(2 * y)}`; })); let near = 0; for (const q of dots) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) if (on.has(`${Math.round(2 * q.x) + i!},${Math.round(2 * q.y) + j!}`)) { near++; break; } expect(near / dots.length).toBeGreaterThan(.99);
    // The bright stars before it are crosses drawn out of dots.
    expect(new PagePicture(ask('barred')!, sheets, [], cam).view(cam, [0, 0], far).stamps.some(q => q.board === true && q.grow < 0)).toBe(true);
    // Most of a disc's dots are near its plane, whatever the eye.
    expect(loose.filter(q => Math.abs(q.at[2]) < .5).length / loose.length).toBeGreaterThan(.9); expect(p.quads!.length).toBeGreaterThan(300); expect(p.quads!.every(q => !q.board && q.p.every(v => Math.abs(v[2]) < 1e-6))).toBe(true);
  }, 60000);
  it('prints each group of stars in its own ink where the page had it so, and in the key ink else', () => {
    const eye = { incl: 30, az: 0, pa: 0, winding: 1 as const, zoom: 1 }, inks = (id: string, drawn?: ObsState['drawn']) => { const page = ask(id, {}, drawn)!, p = new PagePicture(page, sheets, [], eye).view(eye, [0, 0], 1e4); return { page, own: p.stamps.map(q => q.own) }; }, light = inks('stellar_populations'), dark = inks('stellar_populations', { mode: 'chalk' });
    expect(light.page.inks).toBe('light'); expect(dark.page.inks).toBe('dark'); expect(new Set(light.own).size).toBeGreaterThan(8); expect(light.own).toContain(inkOf(PALETTES.light.hii)); expect(dark.own).toContain(inkOf(PALETTES.dark.hii)); expect(new Set(inks('spiral').own)).toEqual(new Set([undefined])); expect(new Set(inks('stellar_populations', { mode: 'ink', colour: false }).own)).toEqual(new Set([undefined])); expect(settled(openedAs({ mode: 'ink' }, 'stellar_populations')).colour).toBe(true);
    for (const c of Object.values(PALETTES.light.ramp)) rgbOf(inkOf(c)).forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 2)); expect(Math.fround(inkOf([1, 1, 1]))).toBe(inkOf([1, 1, 1]));
  }, 60000);
  it('takes the end of a run that was made before for the same merger only', async () => {
    const P = { ...ask('antennae_merger')!.P, mStars: 500 }, made = new CpuMerger({ ...P }, full); await still(); const ends = [made.stars.chosen, made.stars.horizon], step = Math.max(...ends.map(e => Math.max(...e.map(Math.abs)))) / 32767, n = made.stars.n, all = Int16Array.from(ends.flatMap(e => Array.from({ length: 3 * n }, (_, i) => Math.round(e[4 * Math.floor(i / 3) + i % 3]! / step)))), index = { [runName(P)]: { at: 0, stars: n, step } }, kept = recalled(P, index, all)!;
    expect(recalled({ ...P, mStage: 1 }, index, all)).toBeUndefined(); const again = new CpuMerger({ ...P }, full, {}, undefined, kept), a = made.view(1, 1).layers, b = again.view(1, 1).layers; expect(again.stars.ran).toBe(false); const dots = (l: readonly InkLayer[]) => l.reduce((m, q) => m + (q.kind === 'sprites' ? q.instances.length : 0), 0); expect(Math.abs(dots(a) / dots(b) - 1)).toBeLessThan(.01); again.view(1, 1.5); expect(again.stars.ran).toBe(true);
  }, 120000);
  it('has its kept mergers beside its sheets, one for each merger of our scenes', () => { const index = drawn('mergers'); for (const s of ALL_SCENARIOS) { const P = presetOf(s.id) !== undefined && ask(s.id)!.P; if (P && P.merger) expect(index[runName(P)], s.id).toBeDefined(); } });
  it('gives a disc a star field that follows the number of its stars', () => {
    const g = generateProceduralSplats(findScenario('spiral').params), A = drawnScene(g, 160000, 256, 160, sheets).anchors, r = Array.from({ length: A.n }, (_, i) => Math.hypot(A.x[i]!, A.y[i]!)), part = (of: number[]) => of.filter(v => v > 2).length / of.length; expect(part(r)).toBeLessThan(.15); const field = r.filter((_, i) => A.stands![i]); expect(field.length).toBeGreaterThan(6500); expect(part(field)).toBeGreaterThan(.27); expect(part(field)).toBeLessThan(.4);
  }, 60000);
});

describe('under a tide', () => {
  const line = { at: Float32Array.from(Array.from({ length: 21 }, (_, i) => [i / 10, 0, 0]).flat()), id: 5, k: 0, w: 1, a: 1, role: 'arm' as const, taper: true, stretch: false };
  it('thins a stroke that is stretched and tears one that is stretched too far', () => { expect(stretchThin(1)).toBe(1); expect(stretchThin(TEAR)).toBeCloseTo(.15); const same = torn(line, p => p, 1); expect(same).toHaveLength(1); expect([...same[0]!.thin!].every(v => v === 1)).toBe(true); const wide = torn(line, ([x, y, z]) => [1.4 * x, y, z], 1); expect(wide).toHaveLength(1); expect(wide[0]!.thin![9]).toBeCloseTo(stretchThin(1.4), 5); const apart = torn(line, ([x, y, z]) => [x > 1 ? x + 3 : x, y, z], 1); expect(apart).toHaveLength(2); expect(torn(line, ([x, y, z]) => [3 * x, y, z], 1)).toHaveLength(0); });
  it('joins no two pieces of a tail that the tide took out apart', () => {
    const g = generateProceduralSplats(structuredClone(findScenario('merger_three_arm').params)), tails = sceneLines(g.structureCtx.params, g.galaxies!.map(x => x.ctx), sheets, true).ribbons.filter(r => r.role === 'tail'), steps = tails.map(r => Array.from({ length: r.at.length / 3 - 1 }, (_, i) => Math.hypot(r.at[3 * i + 3]! - r.at[3 * i]!, r.at[3 * i + 4]! - r.at[3 * i + 1]!, r.at[3 * i + 5]! - r.at[3 * i + 2]!)).sort((a, b) => a - b));
    expect(tails.length).toBeGreaterThan(0); expect(Math.max(...steps.map(d => d.at(-1)! / d[d.length >> 1]!))).toBeLessThan(6);
  }, 60000);
  it('gives both galaxies of a merger their lines, in their own places', () => { const p = structuredClone(findScenario('antennae_merger').params), g = generateProceduralSplats(p); expect(g.galaxies!.length).toBe(2); const f = sceneLines(g.structureCtx.params, g.galaxies!.map(x => x.ctx), sheets, true), arms = f.ribbons.filter(r => r.role === 'arm' || r.role === 'arm-fibre'); expect(arms.length).toBeGreaterThan(4); expect(f.ribbons.every(r => r.at.every(Number.isFinite))).toBe(true);
    for (const q of g.galaxies!) expect(arms.some(r => Math.hypot(...[0, 1, 2].map(c => r.at[c]! - q.place.centre[c]!)) < 1.2 * q.place.scale)).toBe(true); }, 120000);
});

describe('the first engine\'s dots', () => {
  it('has its sizes: 2.6 to 4.2 of a page of 800 for a dot, old stars finer, young ones larger', () => { expect(dotWidth(4)).toBeCloseTo(1.25 * 2.0592, 3); expect(dotWidth(60)).toBeCloseTo(1.25 * 3.366, 3); const mean = (part: number, young: boolean) => { let s = 0, n = 0; for (let i = 0; i < 4000; i++) { const d = firstDot(i * 7919, part, young, 1, 8, .5); if (!d.form) { s += d.size; n++; } } return s / n; }; expect(mean(0, false)).toBeLessThan(mean(4, false)); expect(mean(4, true)).toBeCloseTo(1.3 * mean(4, false), 5); });
  it('mixes drawn stars in as it did, and deals by chance', () => { let stars = 0, knots = 0, early = 0; const n = 20000; for (let i = 0; i < n; i++) { const d = firstDot(i * 7919, 4, true, 1, 8, .5); if (d.form === 2) stars++; if (d.form === 1) knots++; if (d.order < .1) early++; } expect(stars / n).toBeGreaterThan(.24); expect(stars / n).toBeLessThan(.31); expect(knots / n).toBeGreaterThan(.03); expect(knots / n).toBeLessThan(.06); expect(early / n).toBeCloseTo(.1, 1); let halo = 0; for (let i = 0; i < 2000; i++) halo += Number(firstDot(i, 1, false, 2, 8, .5).form); expect(halo).toBe(0); });
});

describe('slipped plates', () => {
  it('stand out of register beside the ink, the same in the shader, and leave the page alone when off', () => {
    const page = new InkPage(80, 80), paper = { w: 1, h: 1, rgb: Uint8Array.of(255, 255, 255) }; for (let y = 30; y < 50; y++) for (let x = 30; x < 50; x++) page.ink.set([.11, .1, .1, 1], 4 * (y * 80 + x));
    const off = compose(page, MODES.ink, paper), big = new InkPage(800, 800); big.ink.set([.11, .1, .1, 1], 4 * (400 * 800 + 400)); const on = compose(big, MODES.ink, paper, 1, undefined, true), at = (x: number, y: number) => [...on.subarray(3 * (y * 800 + x), 3 * (y * 800 + x) + 3)], field = MODES.ink.field.map(v => Math.round(255 * v));
    expect([...off.subarray(0, 3)]).toEqual(field); expect(at(403, 401)[1]!).toBeLessThan(field[1]!); expect(at(420, 420)).toEqual(field); const text = drawnShader('page'); for (const s of SLIPPED) { for (const v of s.ink) expect(text).toContain(String(v || '0.0')); expect(text).toContain(String(s.gain)); }
  });
});
