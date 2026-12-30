import { componentSamples } from '../../../../makers/cosmos/galaxy/scene/stellar/samples';
import { stellarComponentModel } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { describe, it, expect } from 'vitest';
import { whole, hash, bitmapSheets, sheets } from '../art';
import { type Params, withDefaults, ringROf } from '../../../../../../src/engine/render/drawn/lines/params';
import { makeVariation } from '../../../../../../src/engine/render/drawn/lines/variation';
import { curves } from '../../../../../../src/engine/render/drawn/lines/curves';
import { dustLanes } from '../../../../../../src/engine/render/drawn/lines/galaxy/lanes';
import { InkPage } from '../../../../../../src/engine/render/drawn/page/index';
import type { Camera } from '../../../../../../src/engine/render/drawn/lines/camera';
import { describeParts, vectorRows, coreInstances } from '../../../../../../src/engine/render/drawn/lines/parts';
import { generateProceduralSplats, defaultParams } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { firstScene, firstParams, firstVariation, standsBack } from '../../../../../../src/engine/render/drawn/lines/galaxy/scene';
import { inclKeep, type Drawings, drawPoints, penOf } from '../../../../../../src/engine/render/drawn/draw';
import { spiralArmAngleAtR, evalYoungMidplaneZ } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { allRibbons, ribbonRows, hatchRows, beaded, beads, beadKey, repeats, linesOf, limbsOf } from '../../../../../../src/engine/render/drawn/marks/ribbon';
import { drawnScene } from '../../../../../../src/engine/render/drawn/placement/anchors';
import { defaultCamera, projectPoint3DToScreen } from '../../../../../../src/engine/render/camera/flight/state';
import { drawnUniform } from '../../../../../../src/engine/render/drawn/records';
import { MODES } from '../../../../../../src/engine/render/drawn/marks/paper';
import { limbAlphas } from '../../../../../../src/engine/render/drawn/lines/galaxy/shells';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { trailLine } from '../../../../../../src/engine/render/drawn/lines/sky/lens-marks';

describe('the text of the first engine', () => {
  const strokes = whole('bitmap/strokes'),
    pens = whole('vector/penlines'),
    meta = { dots: whole('bitmap/dots'), knots: { count: whole('bitmap/knots').n }, stars: { count: whole('bitmap/stars').n }, cores: whole('bitmap/cores'), strokes, penlines: pens };
  const PAGE = { strokesAuto: 1, lineWorld: 1, dustAuto: 1, armsAuto: 1, discAuto: 1, barEnds: 1, barAuto: 1, dynAuto: 1, spiralLit: 1, mergerLit: 1 };
  // source: 368ede2b6~1, stroke, hatch and lane records
  const OLD: Record<string, { ask: Partial<Params>; incl: number; roles: Record<string, number>; curves: number; hatches: number; lanes: number }> = {
    plain: { ask: {}, incl: 30, roles: {arm: 2, 'spur': 1}, curves: 102656433, hatches: 26, lanes: 784514402 },
    page: { ask: PAGE, incl: 30, roles: {arm: 2, 'arm-fibre': 10, 'spur': 1, 'lane-ring': 4, 'dust-wisp': 9}, curves: 3665478215, hatches: 40, lanes: 3120588329 },
    barred: {
      ask: { ...PAGE, seed: 11, bar: .8, barStyle: 'ribbon', ring: .5, ringStyle: 'ribbon', dustLines: .6 },
      incl: 20,
      roles: {arm: 2, 'arm-fibre': 9, 'spur': 2, 'ring': 1, 'bar': 1, 'lane-ring': 5, 'dust-wisp': 9},
      curves: 527466355,
      hatches: 186,
      lanes: 2438368356 },
    edge: {
      ask: { ...PAGE, seed: 5, dust: .6, dustLines: .5 },
      incl: 88,
      roles: {arm: 2, 'arm-fibre': 8, 'spur': 1, 'lane-ring': 8, 'dust-wisp': 12, 'edge-on': 1},
      curves: 3298998821,
      hatches: 98,
      lanes: 3477256228 },
    flocculent: {
      ask: { ...PAGE, seed: 9, flocc: .7, arms: 4 },
      incl: 10,
      roles: {'arm-piece': 14, 'arm-fibre': 17, 'spur': 2, 'lane-ring': 5, 'dust-wisp': 18},
      curves: 2416261639,
      hatches: 73,
      lanes: 910279606 },
    torn: {
      ask: { ...PAGE, seed: 3, jet: .8, streams: .9, tail: .7, outline: .4 },
      incl: 50,
      roles: {arm: 2, 'arm-fibre': 10, 'spur': 2, 'lane-ring': 5, 'dust-wisp': 9, 'outline': 2, 'jet': 38, 'stream': 14, 'tail': 10},
      curves: 2060211787,
      hatches: 63,
      lanes: 1209390607 },
  };
  for (const [n, old] of Object.entries(OLD)) it(`gives the old numbers: ${n}`, () => {
    const P = withDefaults(old.ask),
      V = makeVariation(P, meta),
      C = curves(P, V, strokes, old.incl),
      L = dustLanes(P, V, pens, old.incl),
      roles: Record<string, number> = {};
    for (const c of C) roles[c.role] = (roles[c.role] ?? 0) + 1;
    expect(roles).toEqual(old.roles); expect(L.hatches.length).toBe(old.hatches);
    expect(hash(C.flatMap(c => [c.w, c.k, c.a, +c.taper, +c.stretch, +c.edgeAlpha, ...c.pts.flat()]))).toBe(old.curves);
    expect(hash([...L.hatches.flatMap(h => [...h.a, ...h.b, h.offN, h.offY, h.offF, h.dAng, h.len, h.tile]), ...L.pts.flat(), ...L.lines.flat(2), L.laneR])).toBe(old.lanes);
  });
});

const none = { cellW: 1, cellH: 1, count: 0, levels: [] };
class Seen extends InkPage { lines: { x: number; y: number; long: number }[] = []; override stroke(s: { x: Float32Array; y: Float32Array }) {
  this.lines.push({ x: (s.x[0]! + s.x[1]!) / 2, y: (s.y[0]! + s.y[1]!) / 2, long: Math.hypot(s.x[1]! - s.x[0]!, s.y[1]! - s.y[0]!) });
} override ribbon() {} override stamp() {} override blot() {} }

describe('the owner\'s drawings, placed', () => {
  const all = Object.fromEntries(['arms', 'whole', 'env', 'rings', 'bars', 'arcs', 'shells', 'trails', 'penlines', 'companions', 'misc', 'sstars'].map(n => [n, whole(`vector/${n}`)])),
    meta = {
      ...bitmapSheets(),
      penlines: all.penlines,
      vectors: all };
  const OLD: [string, Partial<Params>, Camera, string, number][] = [
    ['drawn arms', { armStyle: 'drawn', arms: 3, pitch: 14, seed: 2 }, { incl: 30, az: 40, pa: 20, winding: 1, zoom: 1 }, 'arms,arms,arms,rings,rings', 1450980923],
    ['bar and ring', { seed: 11, bar: .8, ring: .5, nuclear: 1 }, { incl: 50, az: 10, pa: 0, winding: -1, zoom: 2 }, 'rings,rings,rings,bars', 3315367733],
    ['whole', { seed: 4, whole: 1, envelope: 1 }, { incl: 20, az: 0, pa: 5, winding: 1, zoom: 1.3 }, 'whole,env,rings,rings', 3832716351],
    ['edge on', { seed: 9, whole: 1, dust: .5 }, { incl: 85, az: 70, pa: 30, winding: 1, zoom: 1 }, 'whole,rings', 206396753],
    ['elliptical', { seed: 8, whole: 1, envelope: 1, bulge: 1, arms: 0 }, { incl: 60, az: 0, pa: 45, winding: 1, zoom: 1 }, 'whole,env', 2394590941],
    ['flat', { seed: 11, bar: .8, ring: .5, armStyle: 'drawn' }, { incl: 0, az: 0, pa: 0, winding: 1, zoom: 1 / 84 }, 'arms,arms,rings,rings,rings,bars', 4074661001],
  ];
  for (const [n, ask, cam, atlas, at] of OLD) it(
    `gives the old numbers: ${n}`,
    () => {
      const P = withDefaults(ask),
        V = makeVariation(P, meta),
        parts = describeParts(P, V, meta, cam.incl),
        rows = vectorRows(P, V, meta, parts, cam),
        core = coreInstances(P, meta, cam, null, parts.picks.nuclear);
      expect(rows.map(r => r.atlas).join()).toBe(atlas);
      expect(hash([...rows.flatMap(r => [r.tile, r.x, r.y, ...r.m, r.ps, r.warp?.dk ?? 0, +!!r.warp?.flip]), ...core.flatMap(c => [c.x, c.y, c.layer, c.alpha, ...c.m])])).toBe(at);
    }
  );
  it('lays the bar along our bar, the ring at our ring, and leaves a drawn arm unbent', () => {
    const p = { seed: 4, bar: .8, barLen: .7, barAngleDeg: 40, ring: .6, ringR: 1.6, winding: -1 as const },
      ctx = generateProceduralSplats(defaultParams(p)).structureCtx,
      f = firstScene(ctx, sheets),
      base = f.placed.pens.filter(q => q.group === 'base'),
      R = base.map(q => Math.hypot(q.a[0], q.a[1]));
    expect(base.length).toBeGreaterThan(20);
    expect(f.placed.stamps.filter(q => q.sheet === 'cores')).toHaveLength(1);
    let xx = 0,
      xy = 0,
      yy = 0;
    for (const q of base) if (Math.hypot(q.a[0], q.a[1]) < .75) { xx += q.a[0] ** 2; xy += q.a[0] * q.a[1]; yy += q.a[1] ** 2; }
    expect(Math.abs(Math.sin(.5 * Math.atan2(2 * xy, xx - yy) - ctx.barAngleRad))).toBeLessThan(.25);
    const P = firstParams(ctx);
    expect(ringROf(P)).toBeGreaterThan(.7);
    expect(R.concat(f.placed.stamps.filter(q => q.group === 'base' && q.sheet !== 'cores').map(q => Math.hypot(q.at[0], q.at[1]))).some(r => Math.abs(r / ringROf(P) - 1) < .25)).toBe(true);
    const plain = generateProceduralSplats(defaultParams({ seed: 11 })).structureCtx,
      g = firstScene(plain, sheets).placed.pens.filter(q => q.group === 'arms'),
      picks = describeParts({ ...firstParams(plain), armStyle: 'drawn' }, firstVariation(plain, firstParams(plain), sheets), meta, 0).picks.arms,
      drawn = picks.flatMap(t => sheets.sketches.arms.vec[t]!.l.flatMap(l => Array.from(
        { length: l.length / 2 - 1 },
        (_, i) => Math.hypot(l[2 * i + 2]! - l[2 * i]!, l[2 * i + 3]! - l[2 * i + 1]!) * 2 * 2.6 / .95
      )));
    expect(g.length).toBe(drawn.length);
    expect(g.length).toBeGreaterThan(20);
    g.forEach((q, i) => expect(Math.abs(Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1]) - drawn[i]!)).toBeLessThan(1e-4));
  });
  it(
    'flattens what faces the reader never past its own roundness, and keeps old light rules',
    () => { expect(inclKeep(1)).toBeCloseTo(1, 4); expect(-2.5 * Math.log10(inclKeep(0))).toBeCloseTo(.96, 1); }
  );
});

describe('on this engine\'s galaxy', () => {
  const make = (p: object) => { const ctx = generateProceduralSplats(defaultParams(p)).structureCtx; return { ctx, f: firstScene(ctx, sheets) }; };
  it('lays the long stroke of each arm on our arm, also in a barred galaxy that winds the other way', () => {
    for (const p of [{ seed: 11 }, { seed: 4, bar: .8, barLen: .7, barAngleDeg: 40, winding: -1 }]) { const { ctx, f } = make(p),
      arms = f.ribbons.filter(r => r.role === 'arm');
    expect(arms.length).toBe(ctx.params.flocc > .3 ? 0 : Math.min(ctx.params.arms, ctx.arms.length));
      arms.forEach((r, k) => {
        for (let i = 0; i < r.at.length; i += 30) {
          const x = r.at[i]!, y = r.at[i + 1]!, z = r.at[i + 2]!, R = Math.hypot(x, y), a = Math.atan2(y, x) - spiralArmAngleAtR(ctx, k, R);
          expect(Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))).toBeLessThan(1e-3);
          expect(z).toBeCloseTo(evalYoungMidplaneZ(ctx, R, Math.atan2(y, x), x, y), 4);
        }
      }); }
  });
  it(
    'draws jet, streams and tail only where the record has them, and none of the disc for a torn galaxy',
    () => {
      const roles = (p: object) => new Set(make(p).f.ribbons.map(r => r.role)), plain = roles({ seed: 5 }), all = roles({ seed: 5, jetStrength: .7, streamStrength: .7, outerTail: .6 });
      for (const r of ['jet', 'stream', 'tail'] as const) { expect(plain.has(r)).toBe(false); expect(all.has(r)).toBe(true); }
    }
  );
  const { f } = make({ seed: 11 });
  it(
    'keeps some dots away from its lanes, not all, and none far off',
    () => {
      const g = f.gaps, [x, y] = g.points[Math.floor(g.points.length / 2)]!;
      let n = 0;
      for (let i = 0; i < 1000; i++) n += Number(standsBack(g, x, y, i * 7919));
      expect(n / 1000).toBeGreaterThan(.55);
      expect(n / 1000).toBeLessThan(.97);
      expect(standsBack(g, 9, 9, 3)).toBe(false);
    }
  );
  it('packs ribbons, beads and hatches; a beaded row is laid as beads and not twice', () => {
    const list = allRibbons(f),
      m = sheets.strokes,
      k = m.kind.indexOf('beaded'),
      pearls = [{ ...list[0]!, k, stretch: false }],
      rows = ribbonRows(list, m);
    expect(rows.length % 24).toBe(0);
    expect(rows.every(Number.isFinite)).toBe(true);
    expect(hatchRows(f.hatches, sheets.penlines).length).toBeGreaterThan(24 * f.hatches.length);
    expect(beaded(pearls[0]!, m)).toBe(true);
    expect(ribbonRows(pearls, m).length).toBe(0);
    const few = beads(pearls, m, 60), many = beads(pearls, m, 400);
    expect(few.length).toBeGreaterThanOrEqual(m.pieces[k]!.length);
    expect(many.length).toBeGreaterThan(few.length);
    expect(beadKey(pearls, m, 60)).not.toBe(beadKey(pearls, m, 400));
    for (const b of few) expect(b.tile).toBeLessThan(638);
    expect(repeats(100, 40, m)).toBe(1); expect(repeats(512 * 40 / 64 * 1.4 * 3, 40, m)).toBe(3);
  });
  it(
    'is the default of ink and chalk alone',
    () => { expect(['ink', 'chalk', 'pencil', 'observer'].map(m => linesOf(m))).toEqual(['scans', 'scans', 'grown', 'grown']);
    expect(linesOf('ink', 'grown')).toBe('grown'); }
  );
  it('places its lines on the page as the card does, hatches at their size, and a disc on edge as a thin one', () => {
    const W = 900,
      H = 700,
      D = {
        dots: { ...none, fill: [1] },
        stars: none,
        first: { strokes: { ...none, meta: sheets.strokes }, pieces: none, knots: none, cores: none, sparks: none, penlines: sheets.penlines } } satisfies Drawings,
      scene = drawnScene(generateProceduralSplats(defaultParams({ seed: 11 })), 2000, 256, 160, sheets);
    for (const incl of [30, 88]) { const cam = { ...defaultCamera(W, H), inclDeg: incl, azDeg: 33, paDeg: 20 },
      page = new Seen(W, H),
      u = drawnUniform(cam, { mode: 'ink' }, W, H, 10, 5, 512);
    drawPoints(
      page,
      (x, y, z) => projectPoint3DToScreen(cam, x, y, z),
      u[24]!,
      { ...scene, strands: [] },
      new Float32Array(W * H),
      D,
      { mode: MODES.ink, pen: penOf(H), colour: false, own: 1, wobble: 1 }
    );
      expect(page.lines.length).toBeGreaterThan(20);
      const px = u[15]! / u[24]!, far = page.lines.map(l => l.long).sort((a, b) => a - b).at(-1)!;
      expect(far).toBeGreaterThan(2 * px / 84);
      expect(far).toBeLessThan(40 * px / 84);
      if (incl === 88) {
        const [cx, cy] = projectPoint3DToScreen(cam, 0, 0, 0)!, n = [u[2]!, u[6]!], l = Math.hypot(...n), off = page.lines.map(q => Math.abs((q.x - cx) * n[0]! + (q.y - cy) * n[1]!) / l);
        expect(Math.max(...off)).toBeLessThan(.35 * px);
      } }
  });
});

describe('what stands beside and before a galaxy', () => {
  const make = (p: object) => { const g = generateProceduralSplats(defaultParams(p)); return { g, f: firstScene(g.structureCtx, sheets) }; };
  it('draws each small galaxy the record has where its stars are, and none it has not', async () => {
    expect(make({ seed: 7, companions: 0 }).f.placed.pens.some(q => q.least < 0)).toBe(false);
    await new Promise(r => setTimeout(r));
    const { g, f } = make({ seed: 7, companions: .9 }), at = new Map(f.placed.pens.concat(f.placed.stamps as never).filter(q => q.least < 0).map(q => [q.centre.join(), q]));
    expect(at.size).toBe(3);
    const model = stellarComponentModel(g.structureCtx);
    const count = Math.round(g.structureCtx.params.nStellar * model.plan.fDwarfComps);
    const stars = componentSamples(model, 'companions', count);
    for (const q of at.values()) {
      const [x, y, z] = q.centre;
      const nearby = stars.filter(star => Math.hypot(star.x - x, star.y - y, star.z - z) < .5);
      expect(nearby.length).toBeGreaterThan(20);
      expect(Math.hypot(...q.normal)).toBeCloseTo(1, 4);
    }
  });
  it('lays strokes along our shells, darkest where the eye grazes them', () => {
    expect(make({ seed: 7 }).f.ribbons.some(r => r.role === 'shell')).toBe(false);
    const { f } = make({ seed: 7, arms: 0, bulge: 1, tidalShells: 1, shellTime: 68 }), edge = f.ribbons.filter(r => r.role === 'shell');
    const dots = f.placed.stamps.filter(q => q.group === 'base' && !q.board && q.wide > 0 && !q.grow);
    expect(dots).toHaveLength(6000);
    const far = dots.map(q => Math.hypot(...q.at));
    expect(Math.max(...far)).toBeLessThan(6);
    expect(far.filter(r => r > 1).length).toBeGreaterThan(3000);
    expect(edge.length).toBeGreaterThan(15);
    expect(edge.length % 4).toBe(0);
    expect(edge.filter(r => r.limb).length).toBe(edge.length * 3 / 4);
    const list = allRibbons(f),
      rows = ribbonRows(list, sheets.strokes),
      limbs = limbsOf(list, sheets.strokes, rows)!,
      face = limbs.seen([0, 0, 1])!;
    expect(limbs.seen([0, 0, 1])).toBeUndefined();
    const tipped = Float32Array.from(face.rows), side = limbs.seen([1, 0, 0])!;
    expect(side.rows).not.toEqual(tipped);
    expect(side.at + side.rows.byteLength).toBeLessThanOrEqual(rows.byteLength);
    for (let i = 0; i < side.rows.length; i++) if (i % 24 !== 15) expect(side.rows[i]).toBe(rows[side.at / 4 + i]);
    const pts = edge.find(r => r.limb)!.limb!.pts;
    expect(Math.max(...limbAlphas(pts, [0, 0, 1]))).toBeLessThanOrEqual(1);
  });
  it('draws a trail and cosmic rays once a scene, on the page and not in the sky', () => {
    const scene = drawnScene(generateProceduralSplats(findScenario('antennae_merger').params), 500, 32, 16, sheets),
      page = scene.first!.placed.stamps.filter(q => q.board === 'page'),
      seed = findScenario('antennae_merger').params.seed >>> 0;
    expect(page.filter(q => q.group === 'trail').length).toBeGreaterThan(200);
    expect(page.length).toBeLessThan(3000);
    const line = trailLine(seed),
      n = [-Math.sin(line.angle), Math.cos(line.angle)];
    for (const q of page.filter(q => q.group === 'trail')) { expect(q.centre[0]).toBeCloseTo(line.at[0], 6);
    const off = q.at[0] * n[0]! + q.at[1] * n[1]!;
    expect(off > -2 && off < 15).toBe(true); }
  });
});
