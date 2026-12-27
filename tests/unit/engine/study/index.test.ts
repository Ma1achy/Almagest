// Studied nebulae (engine/study/): objects of the old branches as the engine draws them. Their light against the old programs is held by
// tools/study/lab.mjs, which needs a browser (docs/ports/port-nebulae.md has its numbers); here are the parts that run without one.
import { describe, expect, it } from 'vitest';
import { gridBytes, planetaryGrid } from '../../../../src/engine/study/planetary/make';
import { edgeShape } from '../../../../src/engine/study/edge-gas';
import { e5, EDGE_GRID, edgeTexels } from '../../../../src/engine/study/edge/map';
import { hash } from '../../../../src/engine/study/debris/map';
import { STUDIES, studyBuild, type StudyId } from '../../../../src/engine/study/index';
import { drawWhole, gridKnots, knotList, nebulaRows } from '../../../../src/engine/study/planetary/map';
import measured from '../../../../src/engine/study/planetary/map.json';
import { studyPlace } from '../../../../src/engine/study/place';
import { isShellStudy, shellLook, shellStudy } from '../../../../src/engine/study/debris/shells';
import { StudyRows, STUDY_CHANNELS, STUDY_OWN_ROWS } from '../../../../src/engine/study/rows';
import { NEBULAE, REGIONS, sceneRegion } from '../../../../src/engine/study/scenes';
import { studyPower, studyUniform } from '../../../../src/engine/study/uniform';
import { paletteProblems } from '../../../../src/engine/camera/observe/band-colours';
import { studies, plainMarch } from '../shaders';
import { compileBandLut, haPerMillionLsunR, nebularGroupLight, nebulaUnit, NEBULA_LOG_AGE, studyLight } from '../../../../src/makers/galaxy/spectrum/spectra';
import { makeDefaultObs } from '../../../../src/session/defaults';

const ids = Object.keys(STUDIES) as StudyId[], dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);

describe('a studied nebula', () => {
  it('fits its rows and channels, whichever it is', () => {
    for (const id of ids) {
      const s = studyBuild(id), rows = studyUniform(s, [new Float32Array(3 * s.channels.length).fill(1)]);
      expect(s.own.length, id).toBeLessThanOrEqual(4 * STUDY_OWN_ROWS); expect(s.channels.length, id).toBeLessThanOrEqual(STUDY_CHANNELS);
      expect(rows.every(Number.isFinite), id).toBe(true); expect(rows.byteLength).toBeLessThanOrEqual(65536);
      expect(s.reach, id).toBeGreaterThan(0); expect(s.brightness > 0 && Number.isFinite(s.brightness), id).toBe(true);
      for (const c of s.channels) expect(c.at.every(([um, e]) => um > 0 && e >= 0), `${id} ${c.name}`).toBe(true);
    }
  });
  it('stands so that the default look sees the old picture', () => {
    for (const id of ids) {
      const s = studyBuild(id), p = studyPlace(s, 4730), into = (v: readonly number[]) => p.axes.map(a => dot(a, v));
      const right = [p.up[1] * p.ahead[2] - p.up[2] * p.ahead[1], p.up[2] * p.ahead[0] - p.up[0] * p.ahead[2], p.up[0] * p.ahead[1] - p.up[1] * p.ahead[0]];
      for (const [world, own] of [[p.ahead, s.view], [p.up, s.up], [right, s.right]] as const) into(world).forEach((x, i) => { expect(x, id).toBeCloseTo(own[i]!, 5); });
      const to = p.centre.map((x, i) => x - p.eye[i]!), far = Math.hypot(...to);
      expect(dot(to, p.ahead) / far, id).toBeCloseTo(1, 9);
      // The eye stands outside it.
      expect(far * 4730 / s.pcPerUnit, id).toBeGreaterThan(s.reach);
    }
  });
  it('is named by a scene, in bands the engine has', () => {
    expect(new Set(NEBULAE.map(n => n.id)).size).toBe(NEBULAE.length);
    for (const n of NEBULAE) { expect(isShellStudy(n.study) || (ids as string[]).includes(n.study), n.study).toBe(true); if (n.palette) expect(paletteProblems(n.palette)).toEqual([]); }
    // The planetary nebulae are many: some have scenes, all can be asked for by name.
    for (const id of ids) if (!id.startsWith('planetary-')) expect(NEBULAE.some(n => n.study === id), id).toBe(true);
  });
  it('or is a shell of the old sheets, shown whole and away from the disc', () => {
    for (const n of NEBULAE) if (isShellStudy(n.study)) {
      const shells = shellStudy(n.study, 4730), p = shellLook(n.study, 4730, 10), to = shells[0]!.at.map((x, i) => x - p.eye[i]!);
      expect(dot(to, p.ahead) / Math.hypot(...to)).toBeCloseTo(1, 9); expect(dot(p.up, p.ahead)).toBeCloseTo(0, 9);
      expect(p.ahead[2] * shells[0]!.at[2]).toBeGreaterThan(0);
      for (const { shell } of shells) expect([shell.radiusPc, shell.ha, shell.o3, shell.n2, shell.s2, shell.n].every(Number.isFinite), shell.id).toBe(true);
    }
  });
  it('or a region of the galaxy itself: the brightest young one', () => {
    const r = (q: number, ageMyr: number, key: number) => ({ centre: [0, 0, 0], q, ageMyr, key }), all = [r(5, .5, 1), r(3, 2, 2), r(4, 3, 3), r(9, 6, 4)];
    expect(sceneRegion(all)?.key).toBe(3); expect(sceneRegion(all, x => x.key < 3)?.key).toBe(2); expect(sceneRegion([])).toBeNull();
    expect(new Set([...REGIONS, ...NEBULAE].map(n => n.id)).size).toBe(REGIONS.length + NEBULAE.length);
  });
  it('has kernels of its own, and leaves the plain march without a word of it', () => {
    for (const [name, code] of Object.entries(studies())) if (!name.endsWith('build')) expect(code, name).toContain('st_glow(s, q, vt_from_centre');
    expect(plainMarch).not.toMatch(/st_glow|t_study|VT_PRIM_STUDY/);
  });
  it('shines in the bands its lines lie in', () => {
    const obs = { ...makeDefaultObs(), surveyPreset: 'custom_lambda' as const, look: undefined, bandPalette: undefined, halphaNarrowbandWeight: 0, bandIds: ['custom_r', 'custom_g', 'custom_b'] as [string, string, string],
      bandWavelengthsUm: [6.5e-4, .5007, 34.8] as [number, number, number], bandWidths: [.3, .05, .05] as [number, number, number] };
    const [light] = studyLight(studyBuild('cassiopeia').channels, () => [compileBandLut(obs).lut]), at = (name: string) => { const i = studyBuild('cassiopeia').channels.findIndex(c => c.name === name); return [...light!.subarray(3 * i, 3 * i + 3)]; };
    for (const [name, band] of [['Si', 0], ['[O III]', 1], ['[Si II]', 2]] as const) at(name).forEach((x, c) => { if (c === band) expect(x, name).toBeGreaterThan(0); else expect(x, name).toBe(0); });
    // A line's light grows with its energy and nothing else is left behind for the galaxy's own tables.
    const plain = compileBandLut(obs).lut; expect(compileBandLut(obs).lut).toEqual(plain);
  });
});

it('gives a line the light that the galaxy\'s own nebulae give it', () => {
  // [O III] of a study and of a planetary nebula's row (pn-gpu.ts pnPrims: erg/s over nebulaUnit, times the first row of nebularGroupLight), in the same bands.
  const obs = { ...makeDefaultObs(), redshiftZ: 0, surveyPreset: 'custom_lambda' as const, look: undefined, bandPalette: undefined, halphaNarrowbandWeight: 0, bandIds: ['custom_r', 'custom_g', 'custom_b'] as [string, string, string],
    bandWavelengthsUm: [.6563, .5007, .47] as [number, number, number], bandWidths: [.01, .008, .02] as [number, number, number] };
  const erg = 1e36, group = nebularGroupLight(obs), [light] = studyLight([{ at: [[.5007, 1]] }, { at: [[.6563, 1]] }], () => [compileBandLut(obs).lut]);
  const study = light![1]! * erg / haPerMillionLsunR(NEBULA_LOG_AGE, 0), galaxy = group[1]! * erg / nebulaUnit()[0];
  expect(study / galaxy).toBeGreaterThan(.9); expect(study / galaxy).toBeLessThan(1.1);
  expect(light![3]! * erg / haPerMillionLsunR(NEBULA_LOG_AGE, 0) / (group[4]! * erg / nebulaUnit()[1])).toBeGreaterThan(.8);
  // A study a parsec across in its own unit: its light over its area is the brightness it names.
  const s = studyBuild('cassiopeia'); expect(studyPower(s) * haPerMillionLsunR(NEBULA_LOG_AGE, 0) / s.pcPerUnit ** 2 / s.brightness).toBeCloseTo(1, 9);
});

describe('the old programs\' draws', () => {
  it('has march.cpp\'s hash', () => { expect([hash(10, 7, 3, 11), hash(-3, 5, 2, 9)]).toEqual([4181801731, 2474969971]); });
  it('draws the globules and outer knots that pn.cpp draws', () => {
    // ./pn 70: "knots":128,"ansae":6,"dust":4.40,"star":0.91,"starK":41,"rays":0.70,"torus":2.02
    const W = drawWhole(70);
    expect([W.knots.length, W.N.ansae.length]).toEqual([128, 6]);
    expect(W.dust).toBeCloseTo(4.4, 2); expect(W.star).toBeCloseTo(.91, 2); expect(W.N.starK).toBeCloseTo(41, 0); expect(W.N.rays).toBeCloseTo(.7, 2); expect(W.N.torus).toBeCloseTo(2.02, 2);
    for (const [id, m] of Object.entries(measured)) expect(drawWhole(Number(id)).N.kind, id).toBe(m.kind);
    expect(gridKnots(W, 512).length % 8).toBe(0); expect(nebulaRows(W, 1, 1).length).toBeLessThanOrEqual(4 * STUDY_OWN_ROWS);
  });
  it('lists every globule where a ray through it looks for it', () => {
    const W = drawWhole(70), eye = W.view.map(x => -25 * x) as [number, number, number], list = knotList(W, eye, 1e-3), f = new Float32Array(list.buffer), [count, cells, first] = list, half = f[3]!, side = f.subarray(4, 7), up = f.subarray(8, 11);
    expect(count).toBe(W.knots.length);
    W.knots.forEach((k, i) => {
      const P = k.dir.map(x => x * k.r), w = P.map((x, a) => x - eye[a]!), l = Math.hypot(...w), d = w.map(x => x / l), z = dot(P, d), near = P.map((x, a) => x - z * d[a]!);
      const cell = (x: number) => Math.floor((x / half * .5 + .5) * cells!), c = 4 * (8 + cell(dot(near, [...up])) * cells! + cell(dot(near, [...side]))), at = list[c]!, n = list[c + 1]!;
      expect(Array.from({ length: n }, (_, j) => list[4 * (at + j)])).toContain(i);
      expect(f[4 * (first! + 2 * i) + 3]).toBeCloseTo(k.size, 6);
    });
  });
});

it('no map is larger than the buffer a browser clears it through', () => {
  // The renderer asks for buffers of 256 MB (engine/gpu/context.ts). A map over that lost the device.
  const most = 256 * 2 ** 20;
  for (const room of [1e8, 1e9, 1e10]) expect(gridBytes(...planetaryGrid(room, most))).toBeLessThanOrEqual(most);
  expect(planetaryGrid(1e10, most)).toEqual([384, 192]); expect(planetaryGrid(1e10, 2 ** 30)).toEqual([512, 256]);
  const { W, H } = edgeShape(EDGE_GRID.W); expect(4 * W * H * 6 * (EDGE_GRID.planes + 2)).toBeLessThanOrEqual(most);
});

it('three lights share an exponent and keep a 512th of the greatest', () => {
  const read = (t: number) => { const s = 2 ** ((t >>> 27) - 24); return [t & 511, t >>> 9 & 511, t >>> 18 & 511].map(x => x * s); };
  for (const v of [[1, .5, .25], [3e-5, 0, 1e-6], [511.7, 300, 2], [6e4, 1, 0], [.9999, .1, .1]]) { const top = Math.max(...v); read(e5(v[0]!, v[1]!, v[2]!)).forEach((x, i) => { expect(Math.abs(x - v[i]!)).toBeLessThanOrEqual(top / 512 + 2 ** -24); }); }
  expect(e5(0, 0, 0)).toBe(0);
  expect(edgeTexels({ lines: new Float32Array(11), radio: new Float32Array(6), dust: Float32Array.of(2) }, 1)[5]).toBe(e5(0, 0, 2));
  expect(StudyRows.rows * 16).toBeLessThanOrEqual(65536);
});
