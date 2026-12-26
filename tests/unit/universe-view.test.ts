import { describe, expect, it } from 'vitest';
import { openHome } from '../../src/app/flight-frames';
import { bindCamera } from '../../src/engine/camera/camera-state';
import { paintLevels } from '../../src/ui/level-picture';
import { png } from '../../tools/observe/png';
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
import { survey } from '../../src/universe/survey';
import { entries, fake } from './universe-fake';

const view: View = { width: 800, height: 500, focal: 500, eye: [0, 0, 0], rotation: [1,0,0,0,1,0,0,0,1], axes: [[1,0,0],[0,1,0],[0,0,1]] };
const home = keyOf(HOME);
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
    const debug = ['app/flight-frames','app/level-view','ui/level-picture','session/level-views','engine/level-depth',
      'session/universe-flight','session/body-levels','session/catalogue-view','session/space-levels','universe/survey',
      'engine/level','engine/surface/levels','kinds/planet/land/levels','kinds/ring/levels'];
    expect(debug.filter(f => files.has('src/' + f + '.ts'))).toEqual([]);
  }, 30000);
  it('records the final rows of the sky at both sides of its size and list cuts', () => {
    const list = readEntries(entries(), NOW.origin);
    list.forEach((s, i) => { s.at = [0, 0, -1]; s.ballKpc = s.discKpc = [5, .001, 5, 2][i]!; s.fade = 1; });
    const hidden = new Set([home]), watch = new CatalogueView(home);
    watch.picture(view, NOW.origin, list, hidden);
    const read = () => watch.read({ now: { a: 1, eta: ETA_NOW }, last: { count: list.length, magnitude: 11, seconds: 0 },
      stage: { place: placeOf([0, 0, -1]) } });
    const waves = [.65,.55,.46];
    for (const most of [3, 1]) {
      const { data, counts } = skyTable(view, list, waves, 0, hidden, most, watch.forms);
      const picture = read();
      expect(data).toEqual(skyTable(view, list, waves, 0, hidden, most).data);
      expect(picture.counts.spot + picture.counts.picture).toBe(counts.galaxies);
      expect(picture.galaxies.map(m => m.answer.form)).toEqual(most === 3 ? ['full', 'spot', 'picture', 'picture'] : ['full', 'spot', 'mean', 'mean']);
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
      worker.onmessage!({ data: { id: m.id, value: { ...entries(), survey } } });
    };
    const u = new Universe(host, () => worker, 1);
    await u.open();
    u.tick(0);
    const watch = u.watch = new CatalogueView(home, 11);
    u.refresh();
    const unitKpc = galaxyScale(params);
    async function see(distanceMpc: number) {
      const eye = structuredClone(u.stage.place);
      eye.offset[2] += distanceMpc * 1e6;
      u.put(eye, [...view.axes]);
      for (let i = 0; i < 20; i++) { u.tick(0); await Promise.resolve(); }
      expect(u.pending).toBe(false);
      expect(u.trouble).toBe('');
      u.sky({ width: camera.width, height: camera.height, focal: cameraFocalPx(camera), rotation: cameraRotationMatrix(camera),
        position: cameraEye(camera), unitKpc }, [.65,.55,.46], 0);
      expect(watch.ready).toBe(true);
      return watch.read(u).galaxies.find(g => g.home)?.answer.form;
    }
    expect(await see(.02)).toBe('full');
    expect(await see(50)).toBe('spot');
    expect(await see(.02)).toBe('full');
    expect(calls.filter(c => c.method === 'survey')).toHaveLength(3);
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
    skyTable(camera, list, [.65,.55,.46], 0, hidden, list.length, watch.forms);
    watch.picture(camera, apex, list, hidden);
    const catalogue = watch.read({ stage: { place: sky.recordNow(HOME, ETA_NOW).place }, now: { a: 1, eta: ETA_NOW },
      last: { seconds: 0, count: first.count, magnitude: 11 } });
    expect(watch.ready).toBe(true);
    expect(catalogue.levels.reduce((n,c) => n + c.galaxies, 0)).toBe(first.count + first.survey.faint.count);
    expect(catalogue.galaxies.length).toBeGreaterThan(0);
    expect(catalogue.galaxies.find(m => m.home)?.label).toBe('Home  ' + new Namer(sky).name({ galaxy: HOME })!.name);
    const { dots } = paintLevels({ ...camera, catalogue, name: 'universe', marks: catalogue.galaxies, covers: [] });
    expect(new Set(dots.data).size).toBeGreaterThan(6);
    if (process.env.LEVEL_PICTURES) png('universe-view.png', dots.w, dots.h, new Uint8Array(dots.data.buffer).filter((_, i) => i % 4 !== 3));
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
    const reply = await pool.look(cone, 1, (parts, all) => {
      expect(parts).toHaveLength(2);
      expect(parts.every(p => p.field instanceof Float32Array && p.faint.gpu instanceof ArrayBuffer)).toBe(true);
      expect(all.count).toBe(0);
      const { cells } = catalogueCounts(parts, []);
      missing = cells.filter(c => c.late).length;
      expect(missing).toBeGreaterThan(0);
    });
    expect(reply.missing).toBe(2 * missing);
    pool.close();
  });
  it('keeps the rows cut for space and excludes old sky rows from catalogue counts and reach', () => {
    const answer = entries(), from = { cell: [40,173,51], offset: [0,0,0] } as const;
    const eye = placeOf([...from.cell]), list = readEntries(pickRows(answer, [0,2]), eye);
    const watch = new CatalogueView(home);
    const part = { cells: [], field: new Float32Array(), faint: pickRows(answer, []), ranks: new Map() };
    watch.survey([part], pickRows(answer,[0,1,3]));
    const hidden = new Set<string>();
    skyTable(view, list, [.65,.55,.46], 0, hidden, 1, watch.forms);
    watch.picture(view, eye, list, hidden);
    const wider = { ...view, focal: 100 };
    skyTable(wider, list, [.65,.55,.46], 0, hidden, 1, watch.forms);
    watch.picture(wider, eye, list, hidden);
    const picture = watch.read({ stage: { place: eye }, now: { a: 1, eta: ETA_NOW }, last: { seconds: 0, count: 1, magnitude: 11 } });
    expect(picture.reachMpc).toBe(1);
    expect(picture.levels.reduce((n,r) => n + r.galaxies, 0)).toBe(3);
    expect(picture.galaxies.filter(g => g.answer.why === 'budget')).toHaveLength(2);
    expect(picture.galaxies.find(g => g.home)?.answer.form).toBe(watch.forms.get(home)?.form);
  });
  it('includes a spot whose light just reaches the edge of the sky', () => {
    const one = readEntries(entries(), NOW.origin).slice(0,1);
    Object.assign(one[0]!, { at: [.804,0,-1], ballKpc: .001, discKpc: .001 });
    const watch = new CatalogueView(home), hidden = new Set<string>();
    const { counts } = skyTable(view, one, [.65,.55,.46], 0, hidden, 1, watch.forms);
    watch.picture(view, NOW.origin, one, hidden);
    expect(counts.galaxies).toBe(1);
    expect(watch.read({ stage: { place: NOW.origin }, now: { a: 1, eta: ETA_NOW }, last: { seconds: 0, count: 1, magnitude: 11 } }).counts.spot).toBe(1);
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
    const { dots } = paintLevels({ ...camera, name: 'stars', marks, covers });
    if (process.env.LEVEL_PICTURES) png('arrival-view.png', dots.w, dots.h, new Uint8Array(dots.data.buffer).filter((_, i) => i % 4 !== 3));
    u.close();
  }, 120000);
  it('keeps the altered hosts inside the project size limits', () => {
    const files = ['app/flight-frames', 'app/level-view', 'headless', 'session/universe-flight', 'session/body-levels', 'session/space-levels',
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
