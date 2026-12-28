import { describe, expect, it } from 'vitest';
import { bindCamera } from '../../../../src/engine/render/camera/state';
import { Namer } from '../../../../src/names/name';
import { defaultCamera, cameraFocalPx, cameraRotationMatrix, cameraEye } from '../../../../src/engine/render/camera/flight/state';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyScale } from '../../../../src/makers/cosmos/galaxy/scene/units';
import { ensureParamDefaults, makeDefaultDebugConfig, makeDefaultObs } from '../../../../src/engine/render/camera/defaults';
import { debugGeometry } from '../../../../src/engine/render/views/debug/overlay.dev';
import { flatGround } from '../../../../src/engine/render/debug-picture/cells';
import { FlatScene, SCREEN } from '../../../../src/engine/render/debug-picture/scene';
import { treeBudget } from '../../../../src/engine/render/volume/tree/budget';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { GLYPHS } from '../../../../src/engine/render/drawing/dots';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { Pool, type Call, type Post } from '../../../../src/universe/web/pool';
import { serve } from '../../../../src/universe/serve';
import { HOME, Universe, type Host } from '../../../../src/session/universe';
import { NOW, openCatalogue, placeOf } from '../../../../src/universe/catalogue/index';
import { TIDE } from '../../../../src/universe/address/field';
import { squeeze } from '../../../../src/universe/web/squeeze';
import type { Cone } from '../../../../src/universe/interface';
import { readEntries, skyTable, type View } from '../../../../src/universe/sky/index';
import { survey as tiles, type Survey } from '../../../../src/universe/address/survey';
import { join as joined } from '../../../../src/universe/web/pool';
import type { Sky } from '../../../../src/universe/catalogue/index';
import type { FarEntries } from '../../../../src/universe/interface';
import { entries, fake, openHome } from '../fake';

const view: View = { width: 800, height: 500, focal: 500, eye: [0, 0, 0], rotation: [1,0,0,0,1,0,0,0,1], axes: [[1,0,0],[0,1,0],[0,0,1]] };
const waves = [.65,.55,.46];
function survey(sky: Sky, cone: Cone): FarEntries & { survey: Survey } {
  const parts = [...tiles(sky, cone)], { survey: report, missing } = parts.at(-1)!;
  return Object.assign(joined(parts, true), { survey: report!, missing });
}

describe('the universe view', () => {
  it('keeps the same outer box when the flight panel supplies the only key', () => {
    const place = sceneFrame(1), out = new FlatScene(GLYPHS);
    const frame = out.space(place), budget = treeBudget(0, false, 0);
    const debug = { ...makeDefaultDebugConfig(), showOctree: true, showAxesAndDustBox: false };
    const low: [number, number, number] = [0, 0, 0], high: [number, number, number] = [1, 1, 1];
    const tree = { bounds: [{ place, low, high }], used: budget, room: budget, cursor: null,
      nodes: [{ place, lo: low, edge: 1, level: 0, owner: 0, missing: false }] };
    debugGeometry(out, frame, debug, tree, 1, false);
    expect(out.lines.count).toBe(24);
    expect(out.letters.count).toBe(0);
    expect(out.patches.count).toBe(0);
    flatGround(out, 64, 20, 200, 12);
    expect(out.patches.words[7]).toBe(SCREEN);
    expect(out.patches.words[3]).toBe(0xff000000);
    expect([...out.patches.floats.slice(0, 2)]).toEqual([200, 12]);
    expect([...out.patches.floats.slice(16, 18)]).toEqual([264, 32]);
  });
  it('opens home and reuses the first survey search on the way back', async () => {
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
      const report = { cells: [], field: new Float32Array(), faint: { ...entries(), count: 0 }, ranks: new Map() };
      queueMicrotask(() => {
        worker.onmessage!({ data: { id: m.id, value: entries(), more: true } });
        worker.onmessage!({ data: { id: m.id, value: { ...entries(), count: 0, survey: report }, more: true } });
        worker.onmessage!({ data: { id: m.id } });
      });
    };
    const u = new Universe(host, () => worker, 1);
    await u.open();
    u.tick(0);
    u.watch = { magnitude: 11, survey() {} };
    const unitKpc = galaxyScale(params);
    async function see(distanceMpc: number) {
      const eye = structuredClone(u.stage.place);
      eye.offset[2] += distanceMpc * 1e6;
      u.put(eye, [...view.axes]);
      u.tick(0);
      for (let i = 0; i < 100 && u.pending; i++) { await new Promise(r => setTimeout(r, 20)); u.tick(0); }
      expect(u.pending).toBe(false);
      expect(u.trouble).toBe('');
      return u.sky({ width: camera.width, height: camera.height, focal: cameraFocalPx(camera), rotation: cameraRotationMatrix(camera),
        position: cameraEye(camera), unitKpc }, waves, 0, { reach2: 1 });
    }
    await see(.02);
    await see(50);
    await see(.02);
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
    expect(again.survey.cells.filter(x => x.made)).toHaveLength(0);
    expect(again.survey.cells.filter(x => x.asked)).toHaveLength(first.survey.cells.length);
    expect(again.survey.cells.reduce((n, c) => n + c.haloes, 0)).toBe([...sky.tiles.values()].reduce((n, t) => n + t.count, 0));
    expect(again.survey.cells.reduce((n, c) => n + c.bytes, 0)).toBe(sky.cost().bytes);
    expect(new Namer(sky).name({ galaxy: HOME })!.name.length).toBeGreaterThan(0);
    expect(again.gpu).toEqual(sky.look(cone).gpu);
  }, 120000);
  it('takes the flight direction and the search shape from the same supplied tide tiles', () => {
    const sky = openCatalogue(), point = placeOf([136, 219, 110]).cell;
    let reads = 0;
    const field = sky.squeezed(point, 1, cell => {
      reads++;
      return sky.knot(TIDE, cell).total;
    });
    expect(reads).toBeGreaterThan(0);
    expect(field).toEqual(squeeze(cell => sky.knot(TIDE, cell).total, point, 1));
    expect(field.shape).toBe(sky.shapeAt(point));
    expect(Math.hypot(...field.longest)).toBeCloseTo(1, 12);
    expect(field.longest.reduce((sum, v, i) => sum + v * field.axis[i]!, 0)).toBeCloseTo(0, 12);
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
      const late = parts.flatMap(p => p.cells).filter(c => c.late);
      const unique = new Set(late.map(c => `${c.level}:${c.cell.join(',')}`));
      missing = unique.size;
      expect(missing).toBeGreaterThan(0);
      expect(late).toHaveLength(2 * missing);
    });
    expect(missing).toBeGreaterThan(0);
    expect(count).toBe(0);
    pool.close();
  });
  it('includes a spot whose light just reaches the edge of the sky', () => {
    const one = readEntries(entries(), NOW.origin).slice(0,1);
    Object.assign(one[0]!, { at: [.804,0,-1], ballKpc: .001, discKpc: .001 });
    const { counts } = skyTable(view, one, waves, 0, new Set(), 1);
    expect(counts.galaxies).toBe(1);
  });
});
