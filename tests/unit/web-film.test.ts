import { WebTree } from '../../src/engine/web-tree';
import { scheduler } from 'node:timers/promises';
import { beforeAll, describe, it, expect } from 'vitest';
import { flightFrames as film } from '../../src/app/flight-frames';
import { flightOverlay } from '../../src/session/flight-label';
import { walk } from './film-walk';
import { destination, universeFlight, type Route, type RouteStars } from '../../src/session/universe-flight';
import { dot, len, sub } from '../../src/journey/vec';
import { directionIn } from '../../src/session/flight-course';
import { STAND } from '../../src/engine/solid/visitor';
import { flightFrame } from '../../src/session/flight-frame';
import { webCentreMpc, virialMpc } from '../../src/session/flight-web';
import { starKind } from '../../src/names/where';
import { worldSeed } from '../../src/universe/systems/record';
import { groundHeight, world } from '../../src/kinds/planet/land/relief';
import { convert, PC_PER_KM } from '../../src/core/frames';
import { specOf } from '../../src/search/find';
import { bindCamera } from '../../src/engine/camera/camera-state';
import { paintLevels } from '../../src/ui/level-picture';
import { FlatScene } from '../../src/engine/flat-scene';
import { GLYPHS } from '../../src/ui/dots';
import { galaxyScene } from '../../src/session/galaxy-scene';
import { drawnSeed } from '../../src/universe/address';
import type { Galaxy } from '../../src/universe/census/galaxy';
import { flightFrames } from '../../src/universe/scene-frames';
import { makeSystem } from '../../src/universe/systems/make';
import { placed, systemFrame } from '../../src/engine/body/system';
import { bodyFrame } from '../../src/engine/body/frame';
import { bodyMarks } from '../../src/session/body-levels';
import { defaultCamera, cameraFocalPx } from '../../src/core/camera';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { makeDefaultObs } from '../../src/session/defaults';
import { type Call } from '../../src/universe/pool';
import { Universe, type Host } from '../../src/session/universe';
import { openCatalogue, mpcOf, keyOf } from '../../src/universe/catalogue';
import { ETA_NOW } from '../../src/universe/cosmology';
import { fake, openHome } from './universe-fake';

const view = { width: 800, height: 500 };
const sky = openCatalogue(), parts: string[] = [];
let goal: Route, stars: RouteStars, path: ReturnType<typeof universeFlight>;
beforeAll(async () => {
  await scheduler.yield();
  ({ route: goal, stars } = await destination(sky, part => {
    parts.push(part);
    return scheduler.yield();
  }));
  path = universeFlight(goal);
}, 300000);

describe('the web to a world', () => {
  it('flies to a real star without a step or turn at the joins', async () => {
    const views = await walk(path, goal);
    const close = path.legs.find(l => l.stage === 'sun')!;
    const visit = goal.systems[0];
    const starPc = Math.hypot(...convert(path.step(close.last).eye, visit.frame).offset) * visit.frame.unitPc;
    expect(starPc * 1000 / PC_PER_KM / visit.sun.radius).toBeCloseTo(5, 1);
    expect(path.step(0)).toEqual(universeFlight(goal).step(0));
    for (const view of ['seed', 'web cells', 'tree levels', 'galaxy forms', 'stars', 'star cells', 'density', 'dust',
      'gas', 'orbits', 'zones', 'ground levels', 'height', 'warmth', 'rain', 'matter', 'where things stand'])
      expect(views).toContain(view);
  }, 120000);
  it('opens on 300 Mpc, follows a filament, crosses a cluster and a void, and passes a family', () => {
    const { filament, voidPath, cluster, group } = goal.web;
    const opening = path.step(0), toCentre = sub(webCentreMpc, mpcOf(opening.eye));
    const { camera } = flightFrame(goal, opening, 1512, 945);
    expect(dot(toCentre, opening.rows[2])).toBeCloseTo(-len(toCentre), 9);
    const halfAngle = Math.atan(camera.height / (2 * cameraFocalPx(camera)));
    expect(2 * len(toCentre) * Math.sin(halfAngle)).toBeCloseTo(300, 9);
    for (const [stage, line] of [['filament', filament], ['void', voidPath]] as const) {
      const leg = path.legs.find(l => l.stage === stage)!;
      expect(line.spanMpc).toBeGreaterThan(0);
      for (const i of [leg.first, leg.last]) expect(sky.shapeAt(mpcOf(path.step(i).eye))).toBe(stage);
      expect(sky.shapeAt(line.midMpc)).toBe(stage);
    }
    const pass = path.legs.filter(l => l.stage === 'cluster')[1]!;
    const at = mpcOf(path.step((pass.first + pass.last) / 2).eye);
    expect(len(sub(at, mpcOf(cluster.place)))).toBeLessThan(virialMpc(cluster));
    for (const { place } of [cluster, group.galaxy, goal.first.record, goal.disc.record])
      expect(len(sub(mpcOf(place), webCentreMpc))).toBeLessThanOrEqual(150);
    expect(cluster.galaxy.halo).toBeGreaterThanOrEqual(1e14);
    expect(new Set(group.members.map(keyOf)).size).toBeGreaterThanOrEqual(3);
    for (const m of group.members) expect(keyOf({ ...m, path: m.path.slice(0, 1) })).toBe(keyOf(group.galaxy.address));
    expect(path.legs.filter(l => ['filament','cluster','void','group','galaxy A','galaxy B','disc','star','descent'].includes(l.stage))
      .map(l => l.stage)).toEqual(['filament','cluster','cluster','void','group','group','galaxy A','galaxy B','disc','disc',
        'star','star','descent','star','descent']);
  });
  it('reopens each address and finds the same origins, bodies and ground', () => {
    const { first, disc, systems } = goal;
    expect(first.record.galaxy.kind).not.toBe(disc.record.galaxy.kind);
    expect(stars.get(first.frame.id)!.ring([0, 0, 0], 0).length).toBeGreaterThan(1);
    for (const { record, frame } of [first, disc]) {
      const reopened = sky.recordNow(record.address, ETA_NOW);
      expect(frame.id).toBe(keyOf(record.address));
      expect(frame.cell).toEqual(reopened.place.cell);
      expect(frame.offset).toEqual(reopened.place.offset);
    }
    expect(new Set(systems.map(v => starKind(v.sun))).size).toBe(3);
    for (const visit of systems) {
      const star = stars.get(disc.frame.id)!.star(visit.star.in!)!;
      expect(star.at).toEqual(visit.frame.offset);
      const again = makeSystem(specOf(star));
      const planet = again.bodies.find(b => b.id === visit.planet.id)!;
      expect(planet).toEqual(visit.planet);
      expect(worldSeed(again, planet)).toBe(visit.worldSeed);
    }
    for (const leg of path.legs.filter(l => l.stage === 'descent')) {
      const step = path.step(leg.last), { frames, bodies } = flightFrame(goal, step, 1512, 945);
      const { planet, site, frame } = step.visit!;
      const ground = frames.solid!.find(s => s.frame.id === frame.id + '/' + planet.id)!.ground;
      expect(step.eye.frame).toEqual(ground);
      const land = bodies!.spheres.find(s => s.id === planet.id)!.land!;
      const heightM = groundHeight(world(land, planet.radius), site!.level)(site!.up);
      expect(len(step.eye.offset) - planet.radius - heightM).toBeCloseTo(STAND, 6);
      const horizon = path.step(leg.last + 5 * path.fps);
      const up = directionIn(site!.up, horizon.eye.frame, goal.root);
      expect(dot(up, horizon.rows[2])).toBeCloseTo(0, 9);
      expect(Math.abs(dot(up, horizon.rows[0]))).toBeLessThan(.002);
    }
  }, 120000);
  it('prepares flat views, cell counts, names and measurements for the requested frame only', () => {
    const cells = [1, 2, 3].map(i => ({ worker: 'Crew', level: 10, cell: [i, 0, 0] as [number, number, number],
      galaxies: 1, total: i, elapsedMs: 4 * i, madeMs: 4 }));
    const frames = film(sky, goal, stars, view.width, view.height, path.fps, cells,
      parts.map(part => ({ part, worker: 'Crew', madeMs: 3 })), new WebTree());
    expect(parts).toEqual(['Web route', 'Galaxies and stars', 'Systems and landing sites']);
    expect(frames.frame(0).row.made?.part).toBe(parts[0]);
    expect(frames.last).toBe(path.totalFrames);
    const loading = frames.frame(120);
    expect(loading.galaxies).toBe(2);
    expect(loading.boxes).toHaveLength(2);
    expect(loading.boxes![0]!.place).toBe(goal.root);
    expect(loading.row.lines.join(' ')).toContain('Crew');
    expect(loading.row.lines.join(' ')).toContain('4.00 ms');
    expect(loading.row.pageMs).toBeNull();
    expect(loading.row.lines.join(' ')).toContain('Chip not in yet');
    expect(frames.frame(0).galaxies).toBe(0);
    expect(frames.frame(90).galaxies).toBe(1);
    expect(frames.frame(179).galaxies).toBe(3);
    expect(frames.frame(path.legs[0]!.last).boxes).toHaveLength(3);
    expect(() => frames.frame(1, { frame: 2, pageMs: 1, chipMs: 2 })).toThrow(/Match/);
    for (const leg of path.legs) for (const [k, name] of leg.views.entries()) {
      const frame = Math.floor(leg.first + (k + .5) / leg.views.length * (leg.last - leg.first));
      const current = frames.frame(frame, { frame, chipMs: 2, pageMs: 1 });
      const { row, field, bodies } = current;
      expect(row.view).toBe(name);
      expect(row.lines[2]).toContain('Chip 2.00 ms  Page 1.00 ms');
      expect(current.groundLevels).toBe(name === 'ground levels');
      expect(current.starCells).toBe(name === 'star cells');
      expect(current.things).toBe(name === 'where things stand');
      expect(JSON.parse(JSON.stringify(row)).eye.frame).toBe(current.camera.place!.at.frame.id);
      if (name === 'galaxy forms') expect(field?.form).toBe(leg.galaxy!.record.galaxy.kind);
      if (name === 'density') expect(field && ('totalDens' in field ? field.totalDens : field.densityOverMean)).toBeGreaterThanOrEqual(0);
      if (name === 'dust' || name === 'gas') expect(field?.pointScene?.[2]).toBe(0);
      if (name === 'dust') expect(field?.dustSunPc3).toBeGreaterThanOrEqual(0);
      if (name === 'gas') expect(field?.atomicSunPc3).toBeGreaterThanOrEqual(0);
      if (name === 'height') expect(field?.heightM).toBe(leg.visit!.site!.heightM);
      if (name === 'warmth') expect(field?.warmthK).toBe(leg.visit!.site!.climate!.T);
      if (name === 'rain') expect(field?.rainMYear).toBe(leg.visit!.site!.climate!.R);
      if (name === 'matter') expect(field?.matter?.some(m => m.share > 0)).toBe(true);
      if (name === 'where things stand') expect(field!.grass! + field!.wood!).toBeGreaterThan(0);
      let lines = 0;
      const text: string[] = [];
      flightOverlay({
        space(system) { expect(system).toBe(leg.visit!.frame); return 2; },
        line(space, a, b) { expect(space).toBe(2); expect([...a,...b].every(Number.isFinite)).toBe(true); lines++; },
        text(space, _, line) { expect(space).toBe(1); text.push(line); },
      }, 1, row.lines, field, bodies?.frame);
      expect(text).toEqual(row.lines);
      expect(lines > 0).toBe(name === 'orbits' || name === 'zones' && !!leg.visit!.system.belts.length);
    }
    expect(frames.frame(120).row).toEqual(loading.row);
  }, 120000);
  it('places the star on approach at the centre through the session camera and the body trace', async () => {
    const close = path.legs.find(l => l.stage === 'sun')!;
    const prev = path.step(close.last);
    const visit = goal.systems[0];
    const record = sky.recordNow(goal.disc.record.address, ETA_NOW);
    const camera = defaultCamera(view.width, view.height);
    const params = galaxyScene(record.galaxy as Galaxy, drawnSeed(1, record.address));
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
    await u.open(goal.disc.frame.id);
    u.put(convert(prev.eye, goal.root), prev.rows);
    const system = makeSystem(specOf(visit.star)), frames = flightFrames(galaxyScale(params));
    const scene = placed(system, systemFrame(system, frames.scene, visit.star.at), prev.moment, null);
    const f = bodyFrame(scene, camera, frames, { channels: [[[.65,1]],[[.55,1]],[[.46,1]]], z: 0 });
    const { marks, covers } = bodyMarks('stars', f, { life: null, drawn: [] } as never);
    const star = marks.find(m => m.answer.what === visit.sun.id)!;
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
});
