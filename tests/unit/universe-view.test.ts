import { describe, expect, it } from 'vitest';
import { openHome } from '../../src/app/flight-frames';
import { bindCamera } from '../../src/engine/camera/camera-state';
import { FlatScene } from '../../src/engine/flat-scene';
import { GLYPHS } from '../../src/ui/dots';
import { paintLevels } from '../../src/ui/level-picture';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import ts from 'typescript';
import { places, against, type Listed } from '../../tools/rules.mjs';
import { PC_PER_KM } from '../../src/core/frames';
import { Namer } from '../../src/names/name';
import { CatalogueView, catalogueCounts, distanceRings } from '../../src/session/catalogue-view';
import { cluster, destination, universeFlight } from '../../src/session/universe-flight';
import { galaxyScene } from '../../src/session/galaxy-scene';
import { drawnSeed } from '../../src/universe/address';
import type { Galaxy } from '../../src/universe/census/galaxy';
import { flightFrames } from '../../src/universe/scene-frames';
import { makeSystem } from '../../src/universe/systems/make';
import { placed, systemFrame } from '../../src/engine/body/system';
import { bodyFrame } from '../../src/engine/body/frame';
import { bodyMarks } from '../../src/session/body-levels';
import { defaultCamera, cameraFocalPx, cameraRotationMatrix, cameraEye } from '../../src/core/camera';
import { PRESETS } from '../../src/engine/config';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { ensureParamDefaults, makeDefaultObs } from '../../src/session/defaults';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';
import { Pool, type Call, type Post } from '../../src/universe/pool';
import { serve } from '../../src/universe/worker';
import { HOME, Universe, type Host } from '../../src/session/universe';
import { NOW, openCatalogue, placeOf } from '../../src/universe/catalogue';
import { pickRows } from '../../src/universe/entries';
import { ETA_NOW } from '../../src/universe/cosmology';
import type { Cone, Vec3 } from '../../src/universe/interface';
import { between, keyOf, readEntries, skyTable, spots, type View } from '../../src/universe/sky';
import type { Pictured } from '../../src/session/sky-picture';
import { survey as tiles, type Survey } from '../../src/universe/survey';
import { join as joined } from '../../src/universe/pool';
import type { Sky } from '../../src/universe/catalogue';
import type { FarEntries } from '../../src/universe/interface';
import type { Seen } from '../../src/universe/sky';
import { entries, fake } from './universe-fake';

const view: View = { width: 800, height: 500, focal: 500, eye: [0, 0, 0], rotation: [1,0,0,0,1,0,0,0,1], axes: [[1,0,0],[0,1,0],[0,0,1]] };
const home = keyOf(HOME);
const waves = [.65,.55,.46];
/** All parts of a search in one, with what became of its tiles. */
function survey(sky: Sky, cone: Cone): FarEntries & { survey: Survey } {
  const parts = [...tiles(sky, cone)], { survey: report, missing } = parts.at(-1)!;
  return Object.assign(joined(parts, true), { survey: report!, missing });
}
/** The sky's rows, all of them wanted, and what a view is told of them. */
function drawn(view: View, list: Seen[], full: Set<string>, most = Infinity) {
  const { data, counts, emitted } = skyTable(view, list, waves, 0, full, most);
  const pictured: Pictured = { view, list, full, points: new Float32Array(list.length), rows: emitted,
    profiles: new Map([...emitted].map(([key]) => [key, 1])), magnitudeR: new Float32Array(list.length).fill(10), knownMagnitude: 11 };
  return { data, counts, pictured };
}
const routeSky = openCatalogue();
const fromHome = routeSky.recordNow(HOME, ETA_NOW).place;
const goal = await destination({ seed: 1, record: w => routeSky.record(w.galaxy, ETA_NOW) });
const path = universeFlight(fromHome, goal);

describe('the universe view', () => {
  it('keeps the debug pictures and survey outside the initial module graph', () => {
    const files = new Set<string>();
    function visit(file: string) {
      if (files.has(file)) return;
      files.add(file);
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
      for (const node of source.statements) {
        if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) continue;
        if (ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly : node.isTypeOnly) continue;
        if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
        const path = node.moduleSpecifier.text;
        if (!path.startsWith('.') || path.includes('?')) continue;
        const base = join(dirname(file), path);
        if (!base.startsWith('src/')) continue;
        const next = [base + '.ts', base + '/index.ts', ...base.endsWith('.ts') ? [base] : []].find(f => existsSync(f));
        if (next) visit(next);
      }
    }
    for (const file of ['src/main.ts','src/headless.ts','src/universe/worker.ts']) visit(file);
    const debug = ['app/flight-frames','ui/level-view','ui/level-picture','session/level-views','engine/level-depth',
      'session/universe-flight','session/body-levels','session/catalogue-view','session/space-levels','universe/survey',
      'engine/level','engine/surface/levels','kinds/planet/land/levels','kinds/ring/levels'];
    expect(debug.filter(f => files.has('src/' + f + '.ts'))).toEqual([]);
  }, 30000);
  it('records the final rows of the sky at both sides of its size and list cuts', () => {
    const list = readEntries(entries(), NOW.origin);
    list.forEach((s, i) => { s.at = [0, 0, -1]; s.ballKpc = s.discKpc = [5, .001, 5, 2][i]!; s.fade = 1; });
    const hidden = new Set([home]), watch = new CatalogueView(home);
    for (const most of [3, 1]) {
      const { counts, pictured } = drawn(view, list, hidden, most);
      const picture = watch.read({ now: { a: 1, eta: ETA_NOW } as Universe['now'], stage: { place: placeOf([0, 0, -1]) }, from: NOW.origin, pictured });
      expect(picture.counts.profile).toBe(counts.galaxies);
      expect(picture.galaxies.map(m => m.answer.form)).toEqual(most === 3 ? ['full', 'profile', 'profile', 'profile'] : ['full', 'profile', 'even', 'even']);
      expect(picture.galaxies.map(m => m.answer.samples)).toEqual(most === 3 ? [0, 1, 2, 2] : [0, 1, 0, 0]);
      expect(picture.galaxies.map(m => m.radiusPx)).toEqual(spots(view, list).map(s => s.size));
    }
  });
  it('attaches in the middle of a question and follows the real fold of the home galaxy', async () => {
    const camera = defaultCamera(view.width, view.height), params = ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams);
    const host: Host = { camera, params, obs: { ...makeDefaultObs(), redshiftZ: 0 }, qualityTier: 'desktop_96k',
      renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' }, markDirty() {}, markModelDirty() {}, setCameraMode() {} };
    openHome({
      setInstrument({ obs }) { Object.assign(host.obs, obs); },
      setCamera(patch) { Object.assign(camera, patch); bindCamera(camera, params, host.obs); },
    }, view.width, view.height);
    expect(camera.mode).toBe('fly');
    expect(cameraFocalPx(camera)).toBeCloseTo(view.height / (2 * Math.tan(Math.PI / 6)));
    const calls: Call[] = [], worker = fake(calls), send = worker.postMessage;
    worker.postMessage = message => {
      const m = message as Call;
      if (m.method !== 'survey') return send(m);
      calls.push(m);
      const survey = { cells: [], field: new Float32Array(), faint: { ...entries(), count: 0 }, ranks: new Map() };
      queueMicrotask(() => {
        worker.onmessage!({ data: { id: m.id, value: entries(), more: true } });
        worker.onmessage!({ data: { id: m.id, value: { ...entries(), count: 0, survey }, more: true } });
        worker.onmessage!({ data: { id: m.id } });
      });
    };
    const u = new Universe(host, () => worker, 1);
    await u.open();
    u.tick(0);
    const watch = u.watch = new CatalogueView(home, 11);
    const unitKpc = galaxyScale(params);
    async function see(distanceMpc: number) {
      const eye = structuredClone(u.stage.place);
      eye.offset[2] += distanceMpc * 1e6;
      u.put(eye, [...view.axes]);
      u.tick(0);
      for (let i = 0; i < 100 && u.pending; i++) { await new Promise(r => setTimeout(r, 20)); u.tick(0); }
      expect(u.pending).toBe(false);
      expect(u.trouble).toBe('');
      u.sky({ width: camera.width, height: camera.height, focal: cameraFocalPx(camera), rotation: cameraRotationMatrix(camera),
        position: cameraEye(camera), unitKpc }, waves, 0, { reach2: 1 });
      expect(watch.ready).toBe(true);
      return watch.read(u).galaxies.find(g => g.home)?.answer.form;
    }
    expect(await see(.02)).toBe('full');
    expect(await see(50)).toBe('point');
    expect(await see(.02)).toBe('full');
    // The way back is still known from the first search.
    expect(calls.filter(c => c.method === 'survey')).toHaveLength(2);
    u.close();
  });
  it('counts the actual held tiles, including a reused walk, without changing the catalogue', () => {
    const sky = openCatalogue(), apex = placeOf([136, 219, 110]);
    const cone: Cone = { ...NOW, apex, axis: [0,1,0], cosHalf: -1, chi: [0, 3], cut: { magnitude: 11 } };
    const cold = survey(sky, { ...cone, heldOnly: true });
    expect(cold.survey.cells.filter(c => c.late)).toHaveLength(cold.missing);
    const first = survey(sky, cone), again = survey(sky, cone);
    expect(first.count).toBeGreaterThan(0);
    expect(again.survey.field.length).toBeGreaterThan(0);
    const { cells, levels } = catalogueCounts([again.survey], readEntries(again, apex));
    expect(cells.filter(x => x.made)).toHaveLength(0);
    expect(cells.filter(x => x.asked)).toHaveLength(first.survey.cells.length);
    expect(cells.reduce((n,c) => n + c.galaxies, 0)).toBe(again.count);
    expect(levels.reduce((n,c) => n + c.haloes, 0)).toBe([...sky.tiles.values()].reduce((n,t) => n + t.count, 0));
    expect(levels.reduce((n,c) => n + c.bytes, 0)).toBe(sky.cost().bytes);
    const watch = new CatalogueView(home), list = readEntries(first, apex), hidden = new Set<string>();
    const eye = between(apex, sky.recordNow(HOME, ETA_NOW).place);
    eye[2] += 2;
    const camera = { ...view, width: 1120, height: 640, focal: 550, eye };
    watch.survey([first.survey]);
    const catalogue = watch.read({ stage: { place: sky.recordNow(HOME, ETA_NOW).place }, now: { a: 1, eta: ETA_NOW } as Universe['now'],
      from: apex, pictured: drawn(camera, list, hidden).pictured });
    expect(watch.ready).toBe(true);
    expect(catalogue.levels.reduce((n,c) => n + c.galaxies, 0)).toBe(first.count + first.survey.faint.count);
    expect(catalogue.galaxies.length).toBeGreaterThan(0);
    expect(catalogue.galaxies.find(m => m.home)?.label).toBe('Home  ' + new Namer(sky).name({ galaxy: HOME })!.name);
    const out = new FlatScene(GLYPHS);
    paintLevels(out, { ...camera, catalogue, name: 'universe', marks: catalogue.galaxies, covers: [] });
    expect(out.marks.count).toBe(catalogue.field.length + catalogue.galaxies.length);
    expect(out.lines.count / 2).toBeGreaterThanOrEqual(catalogue.links.length + catalogue.rings.reduce((n, r) => n + r.lines.length, 0));
    expect(out.letters.count).toBeGreaterThan(100);
    expect(again.gpu).toEqual(sky.look(cone).gpu);
  }, 120000);
  it('uses the age of the emitting universe for distant rings', () => {
    const rings = distanceRings(view, 1000, ETA_NOW);
    expect(rings.every(r => r.agoYears > 0 && r.agoYears < r.distanceLy && r.lines.length)).toBe(true);
  });
  it('transfers the worker answers and counts shared missing cells once', async () => {
    const pool = new Pool(2, () => {
      const reply = serve((data, transfer) => worker.onmessage!({ data: structuredClone(data, { transfer }) }));
      const worker: Post = { postMessage: message => { void reply(message as Call); }, onmessage: null };
      return worker;
    });
    const cone: Cone = { ...NOW, apex: placeOf([136, 219, 110]), axis: [0,1,0], cosHalf: -1,
      chi: [0,3], cut: { magnitude: 11 }, heldOnly: true };
    let missing = 0;
    let count = 0;
    await pool.stream(cone, part => { count += part.count; }, undefined, parts => {
      expect(parts).toHaveLength(2);
      expect(parts.every(p => p.field instanceof Float32Array && p.faint.gpu instanceof ArrayBuffer)).toBe(true);
      const { cells } = catalogueCounts(parts, []);
      missing = cells.filter(c => c.late).length;
      expect(missing).toBeGreaterThan(0);
      expect(parts.flatMap(p => p.cells).filter(c => c.late)).toHaveLength(2 * missing);
    });
    expect(missing).toBeGreaterThan(0);
    expect(count).toBe(0);
    pool.close();
  });
  it('tells what the store holds but the picture has no room for from what is too faint for the search', () => {
    const answer = entries(), from = { cell: [40,173,51], offset: [0,0,0] } as const;
    const eye = placeOf([...from.cell]), list = readEntries(pickRows(answer, [0,1,2]), eye);
    const watch = new CatalogueView(home);
    watch.survey([{ cells: [], field: new Float32Array(), faint: pickRows(answer, [2,3]), ranks: new Map() }]);
    const { pictured } = drawn(view, list, new Set(), 1);
    const picture = watch.read({ stage: { place: eye }, now: { a: 1, eta: ETA_NOW } as Universe['now'], from: eye, pictured });
    expect(picture.reachMpc).toBe(Math.max(...list.map(g => Math.hypot(...g.at))));
    expect(picture.levels.reduce((n,r) => n + r.galaxies, 0)).toBe(4);
    const why = (key: string) => picture.galaxies.find(g => g.answer.what === key)?.answer;
    const inView = new Set(spots(view, list).map(s => s.seen.key));
    for (const { key } of list) if (inView.has(key))
      expect(why(key)).toMatchObject(pictured.rows.has(key) ? { form: 'profile', why: 'size' } : { form: 'even', why: 'budget' });
  });
  it('includes a spot whose light just reaches the edge of the sky', () => {
    const one = readEntries(entries(), NOW.origin).slice(0,1);
    Object.assign(one[0]!, { at: [.804,0,-1], ballKpc: .001, discKpc: .001 });
    const watch = new CatalogueView(home), { counts, pictured } = drawn(view, one, new Set(), 1);
    expect(counts.galaxies).toBe(1);
    expect(watch.read({ stage: { place: NOW.origin }, now: { a: 1, eta: ETA_NOW } as Universe['now'], from: NOW.origin, pictured }).counts.profile).toBe(1);
  });
  it('flies to a real star without a step or turn at the joins', () => {
    const length = (v: Vec3) => Math.hypot(...v);
    let prev = path.step(0), maxStep = 0, maxTurn = 0, far = 0;
    for (let i = 1; i <= path.totalFrames; i++) {
      const step = path.step(i);
      for (const axis of step.rows) expect(length(axis)).toBeCloseTo(1, 12);
      expect(step.rows[1].reduce((n,x,k) => n + x * step.rows[2][k]!, 0)).toBeCloseTo(0, 12);
      maxStep = Math.max(maxStep, length(between(step.eye, prev.eye)) / Math.min(prev.homeMpc, prev.starMpc));
      maxTurn = Math.max(maxTurn, Math.acos(Math.min(1, step.rows[2].reduce((n,x,j) => n + x * prev.rows[2][j]!, 0))));
      far = Math.max(far, step.homeMpc);
      prev = step;
    }
    expect(far).toBeGreaterThan(1000);
    expect(maxStep).toBeLessThan(.14);
    expect(maxTurn).toBeLessThan(.09);
    expect(prev.starMpc * 1e9 / PC_PER_KM / goal.radiusM).toBeCloseTo(5, 1);
    expect(path.step(0)).toEqual(universeFlight(fromHome, goal).step(0));
  }, 120000);
  it('places the final star at the centre through the session camera and the body trace', async () => {
    const prev = path.step(path.totalFrames);
    const record = routeSky.recordNow(cluster, ETA_NOW);
    const camera = defaultCamera(view.width, view.height);
    const params = galaxyScene(record.galaxy as Galaxy, drawnSeed(1, cluster));
    const host: Host = { camera, params, obs: { ...makeDefaultObs(), redshiftZ: 0 }, qualityTier: params.qualityTier,
      renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' }, markDirty() {}, markModelDirty() {}, setCameraMode() {} };
    openHome({
      setInstrument({ obs }) { Object.assign(host.obs, obs); },
      setCamera(patch) { Object.assign(camera, patch); bindCamera(camera, params, host.obs); },
    }, view.width, view.height);
    const worker = fake();
    worker.postMessage = message => {
      const { id, method } = message as Call;
      if (method === 'record') worker.onmessage!({ data: { id, value: record } });
    };
    const u = new Universe(host, () => worker, 1);
    await u.open(path.target);
    u.put(prev.eye, prev.rows);
    const system = makeSystem(goal.system), frames = flightFrames(galaxyScale(params));
    const scene = placed(system, systemFrame(system, frames.scene, goal.system.at), prev.moment, null);
    const f = bodyFrame(scene, camera, frames, { channels: [[[.65,1]],[[.55,1]],[[.46,1]]], z: 0 });
    const { marks, covers } = bodyMarks('stars', f, { life: null, drawn: [] } as never);
    const star = marks.find(m => m.answer.what === goal.starId)!;
    expect(star.answer.form).toBe('disc');
    expect(Math.hypot(star.x - camera.width/2, star.y - camera.height/2)).toBeLessThan(1);
    expect(star.radiusPx / cameraFocalPx(camera)).toBeCloseTo(Math.asin(1/5), 2);
    const out = new FlatScene(GLYPHS);
    paintLevels(out, { ...camera, name: 'stars', marks, covers });
    // The star's outline on the flat picture: the tangent of its angle, a little more than the angle that `radiusPx` counts.
    const x = [...out.lines.floats.subarray(0, 8 * out.lines.count)].filter((_, i) => i % 8 === 0);
    expect((Math.max(...x) - Math.min(...x)) / 2).toBeCloseTo(cameraFocalPx(camera) * Math.tan(star.radiusPx / cameraFocalPx(camera)), 0);
    u.close();
  }, 120000);
  it('keeps the altered hosts inside the project size limits', () => {
    const files = ['app/flight-frames', 'ui/level-view', 'headless', 'session/universe-flight', 'session/body-levels', 'session/space-levels',
      'session/catalogue-view', 'session/level-views', 'ui/level-picture', 'engine/level', 'engine/choose', 'engine/volume/host', 'kinds/planet/land/choose', 'engine/surface/levels', 'engine/surface/draws',
      'engine/surface/points', 'engine/renderer-owner', 'engine/body/scene', 'engine/body/system', 'kinds/planet/land/levels', 'kinds/ring/ring',
      'engine/level-depth', 'engine/surface/planes', 'kinds/ring/levels', 'names/name', 'makers/galaxy/scene/stellar-footprint',
      'kinds/planet/living/stream', 'kinds/planet/living/waves', 'kinds/planet/sea', 'universe/entries', 'universe/web', 'universe/worker',
      'universe/survey', 'universe/pool', 'session/universe', 'universe/catalogue', 'universe/sky', 'engine/renderer', 'engine/surface/host', 'kinds/planet/land/store', 'engine/body/pass'];
    const sources = new Map(files.map(f => [`src/${f}.ts`, readFileSync(`src/${f}.ts`, 'utf8')]));
    const sizes: Listed[] = JSON.parse(readFileSync('tools/rules.json', 'utf8'));
    expect(against(sizes, places(sources)).fresh).toEqual([]);
  });
});
