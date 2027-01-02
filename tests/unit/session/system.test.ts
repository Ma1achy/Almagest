import { valueOf } from '../names/value';
import { expect, it, vi } from 'vitest';
import { bareView } from '../../../src/app/views/cards.dev';
import { viewKey } from '../../../src/app/views/key.dev';
import { cameraFocalPx, defaultCamera, projectPoint3DToScreen, type CameraState } from '../../../src/engine/render/camera/flight/state';
import { cameraQuaternionFromRows } from '../../../src/engine/render/camera/flight/orientation';
import { positionAt, convert, type Vec3 } from '../../../src/core/physics/frames/coordinates';
import { cameraIn } from '../../../src/engine/render/camera/flight/view-axes';
import type { BareRequest } from '../../../src/engine/render/frame/choice';
import { systemFrames } from '../../../src/engine/simulate/worlds/scene';
import { placed, systemFrame } from '../../../src/session/star-systems/scene';
import { outward } from '../../../src/universe/systems/orbits/outward';
import { DEBUG } from '../../../src/engine/run/config/debug-overlay';
import { FlatScene, Shape } from '../../../src/engine/render/debug-picture/scene';
import { heatColour, planetColour } from '../../../src/engine/render/level/system';
import { WebTree } from '../../../src/engine/render/web/tree';
import { OpenGalaxies } from '../../../src/session/galaxy/galaxies';
import { inquiry } from '../../../src/session/inquiry/index';
import { BareSelection } from '../../../src/session/selection';
import { SystemCharts } from '../../../src/session/map/charts';
import { OpenUniverse } from '../../../src/session/world';
import { systemMap } from '../../../src/session/map/system';
import { openCatalogue } from '../../../src/universe/catalogue/index';
import { SECOND } from '../../../src/universe/time/clock';
import { withLife } from '../../../src/universe/common';
import { sceneFrame } from '../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../src/universe/systems/make';
import { AU } from '../../../src/universe/systems/record';
import { GLYPHS } from '../../../src/engine/render/glyphs/dots';

const system = withLife(makeSystem({ seed: 33, mass: 1, age: 4.6, metals: 0, stars: 1 }), { imagined: 0, peoples: 1 });
const scene = sceneFrame(1), frame = systemFrame(system, scene, [1, 2, .1]);
const map = systemMap(system, 0n), flip = outward(system);
const sun = map.bodies.find(b => b.kind === 'star')!, moon = map.bodies.find(b => b.kind === 'moon')!;
const planet = map.bodies.find(b => b.id === moon.about)!;
const pole = flip([0, 0, 1]);

function request(distanceM: number, centreM = sun.at, time = 0n): BareRequest {
  const eye = centreM.map((x, i) => x + pole[i]! * distanceM) as Vec3;
  const place = positionAt(frame, eye), flyPos = convert(place, scene).offset;
  const camera: CameraState = { ...defaultCamera(1600, 1000), mode: 'fly', fovYDeg: 60, flyPos,
    flyQuat: cameraQuaternionFromRows([...flip([1, 0, 0]), ...flip([0, -1, 0]), ...pole]), place: { at: place, flyPos } };
  const bodies = placed(system, frame, time, eye, 3);
  return { address: scene.id, frames: { scene, known: [scene, ...systemFrames(bodies).known] },
    camera, bodies, time, viewChanged: true, debug: { ...DEBUG, system: 'bare' } };
}

function picture() {
  const root = scene.parent!, space = { frame: root, cell: scene.cell };
  const make = vi.fn(systemMap);
  const universe = new OpenUniverse({ tree: new WebTree(), space }, new OpenGalaxies(openCatalogue(), root), new SystemCharts(make));
  const selection = new BareSelection(undefined, undefined, undefined, universe);
  selection.out = new FlatScene(GLYPHS);
  const { out } = selection, text = vi.spyOn(out, 'text'), mark = vi.spyOn(out, 'mark'), line = vi.spyOn(out, 'line');
  let first = true;
  const ask = (data: BareRequest) => {
    text.mockClear(); mark.mockClear(); line.mockClear();
    const reply = selection.answer(first ? { systemRecords: new Map([[frame.id, system]]), ...data } : data);
    first = false;
    expect(reply.result.error).toBe('');
    return reply;
  };
  return { ask, out, make, mark, text, line, selection };
}

it('keeps only a star point at a distance, even with spheres already supplied', () => {
  const { ask, out, mark, make } = picture();
  ask(request(1e6 * AU));
  expect(make).not.toHaveBeenCalled();
  expect(out.marks.count).toBe(1);
  expect(mark.mock.calls[0]!.slice(1, 4)).toEqual(sun.at);
  expect(out.lines.count + out.letters.count + out.patches.count).toBe(0);
});

it('draws both edges of every belt and the closed paths at the given moment, including bodies outside the sphere budget', () => {
  const { ask, out, line, text, mark } = picture();
  const data = request(90 * AU);
  ask(data);
  const paths = [...map.orbits.map(o => o.points), ...map.belts.flatMap(b => b.edges)];
  expect(map.belts.length).toBeGreaterThan(0);
  expect(out.lines.count).toBe(2 * paths.reduce((sum, path) => sum + path.length - 1, 0));
  let i = 0;
  for (const path of paths) {
    for (let j = 1; j < path.length; j++) {
      const [space, from, to] = line.mock.calls[i++]!;
      expect(out.spaces[space]!.frame.id).toBe(frame.id);
      expect([from, to]).toEqual([path[j - 1], path[j]]);
    }
  }
  const names = text.mock.calls.map(c => c[2]);
  expect(names).toContain(sun.name);
  expect(names).toContain(map.bodies.find(b => b.kind === 'planet')!.name);
  expect(names).not.toContain(moon.name);
  expect(mark.mock.calls.filter(c => c[4] === planetColour).length).toBeGreaterThan(data.bodies!.spheres.length);
  const star = mark.mock.calls.find(c => c[4] === heatColour(system.bodies[0]!.temperature));
  expect(star?.[6]).toBeGreaterThanOrEqual(5);
  expect(star?.[7]).toBe(Shape.cross);
});

it('shows the moon and orbiting craft by their own marks and keeps the resolved planet and its name', () => {
  const { ask, out, text, mark } = picture();
  const data = request(150 * planet.radius, planet.at);
  ask(data);
  const names = text.mock.calls.map(c => c[2]);
  expect(names).toContain(planet.name);
  expect(names).toContain(moon.name);
  const ship = map.ships.find(s => s.about === planet.id)!;
  expect(names).toContain(ship.label);
  const sign = (p: Vec3) => mark.mock.calls.find(c => c.slice(1, 4).every((x, i) => x === p[i]));
  expect(sign(planet.at)).toBeUndefined();
  expect(out.patches.count).toBeGreaterThan(0);
  expect(sign(moon.at)?.[7]).toBe(Shape.diamond);
  expect(sign(ship.at)?.[7]).toBe(Shape.square);
  expect(sign(moon.at)?.[4]).not.toEqual(sign(ship.at)?.[4]);
  expect(sign(moon.at)?.[6]).toBeGreaterThanOrEqual(5);
  expect(sign(ship.at)?.[6]).toBeGreaterThanOrEqual(5);
});

it('lays out the dotted names without overlaps and lets the largest disc name itself first', () => {
  const { ask, out, text } = picture();
  const data = request(90 * AU);
  ask(data);
  const camera = cameraIn(data.camera, data.frames, frame);
  expect(text.mock.calls[0]?.[2]).toBe(sun.name);
  const boxes = text.mock.calls.map(([, p, name, , dx = 0, dy = 0, dot = 1]) => {
    const [x, y] = projectPoint3DToScreen(camera, ...p)!;
    return { x: x + dx, y: y + dy, right: x + dx + out.textWidth(name, dot), bottom: y + dy + 9 * dot };
  });
  expect(boxes.length).toBeGreaterThan(1);
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1))
    expect(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y).toBe(true);
  for (const body of map.bodies) {
    const [x, y] = projectPoint3DToScreen(camera, ...body.at)!;
    expect(boxes.some(b => x >= b.x && x <= b.right && y >= b.y && y <= b.bottom), body.name).toBe(false);
  }
});

it('places the name beyond the visible limb when a planet fills the short side of the view', () => {
  const { ask, text } = picture();
  const data = request(2 * planet.radius, planet.at);
  ask({ ...data, bodies: null });
  const name = text.mock.calls.find(c => c[2] === planet.name);
  expect(name).toBeDefined();
  expect(Math.abs(name![4]!)).toBeGreaterThan(data.camera.height / 2);
});

it('reuses the map across camera moves, sends nothing on a still redraw and moves with the clock', () => {
  const { ask, out, make, line, mark, text } = picture();
  const data = request(90 * AU);
  ask(data);
  expect(out.lines.count).toBeGreaterThan(0);
  const still = { ...data, bodies: undefined, viewChanged: false };
  expect(ask(still).transfer).toEqual([]);
  expect(ask({ ...still, wake: true }).result.edits.every(e => e === undefined)).toBe(true);
  expect(line.mock.calls.length).toBe(0);
  expect(mark).not.toHaveBeenCalled();
  expect(text).not.toHaveBeenCalled();
  ask(request(150 * planet.radius, planet.at));
  expect(line.mock.calls.length).toBe(0);
  expect(make).toHaveBeenCalledTimes(1);
  const later = 86400n * SECOND;
  ask(request(90 * AU, sun.at, later));
  expect(make).toHaveBeenCalledTimes(2);
  expect(line.mock.calls[0]![1]).toEqual(systemMap(system, later).orbits[0]!.points[0]);
  expect(line.mock.calls[0]![1]).not.toEqual(map.orbits[0]!.points[0]);
});

it('moves no name faster than it eases while the eye goes to the planets and back', () => {
  const { ask, text } = picture(), names = new Map<string, { ink: number; side: string }>(), sides = new Map<string, string>();
  let most = 0, changes = 0;
  const look = (data: BareRequest) => {
    ask(data);
    const now = new Map(text.mock.calls.map(c => [c[2] + ' ' + c[1].join(), { ink: c[3] >>> 24, side: Math.sign(Math.round(c[4]! / 3)) + ' ' + Math.sign(Math.round((c[5]! + 9) / 3)) }]));
    if (names.size) for (const name of new Set([...names.keys(), ...now.keys()])) {
      const a = names.get(name), b = now.get(name), same = a?.side === b?.side;
      if (b && sides.has(name) && sides.get(name) !== b.side) changes++;
      if (b) sides.set(name, b.side);
      most = Math.max(most, same ? Math.abs(a!.ink - b!.ink) : Math.max(a?.ink ?? 0, b?.ink ?? 0));
    }
    names.clear();
    for (const [name, one] of now) names.set(name, one);
  };
  for (let i = 0; i < 2000; i++) look({ ...request(10 * 9 ** (Math.cos(i / 600) ** 2) * AU), nowS: 5 + i / 60 });
  expect(names.size).toBeGreaterThan(1);
  expect(changes).toBeGreaterThan(0);
  expect(most / 255).toBeLessThan(.15);
});

it('keeps two neighbouring systems in their own frames without a selected body scene', () => {
  const { ask, out, make, line } = picture();
  const data = request(90 * AU);
  const other = makeSystem({ ...system.spec, seed: 13 });
  const next = systemFrame(other, scene, convert(positionAt(frame, [10 * AU, 0, 0]), scene).offset);
  const systemRecords = new Map([[frame.id, system], [next.id, other]]);
  const reply = ask({ ...data, frames: { scene, known: [scene, frame, next] }, bodies: null, systemRecords });
  expect(reply.result.reading.chosen.orbits).toBe(2);
  expect(make).toHaveBeenCalledTimes(2);
  expect(new Set(line.mock.calls.map(([i]) => out.spaces[i]!.frame.id))).toEqual(new Set(systemRecords.keys()));
});

it('can identify a planet by its name and trace its path through the existing what inquiry', async () => {
  const { selection, ask } = picture();
  const data = { ...request(90 * AU), look: true };
  ask(data);
  const tell = inquiry(selection, data, { of: 'what', name: planet.name });
  const told = await tell(ask(data).result);
  expect(told).toMatchObject({ hit: { level: 'orbits', drawnAs: 'mark', thing: expect.stringContaining(planet.name) },
    law: expect.arrayContaining([expect.objectContaining({ at: expect.stringMatching(/^src\/session\/map\/system\.ts:[1-9]/) })]) });
});

it('grows lines and names with projected size and retraces that growth on departure', () => {
  const { ask, line, text } = picture();
  const reachM = Math.max(...system.belts.map(b => b.outer));
  const focalPx = cameraFocalPx(request(AU).camera);
  const opacity = (radiusPx: number) => {
    ask(request(reachM * focalPx / radiusPx));
    return [(line.mock.calls[0]?.[3] ?? 0) >>> 24, (text.mock.calls[0]?.[3] ?? 0) >>> 24];
  };
  const far = opacity(1), opening = opacity(16), close = opacity(200);
  expect(far).toEqual([0, 0]);
  for (const [i, value] of opening.entries()) {
    expect(value).toBeGreaterThan(0);
    expect(value).toBeLessThan(close[i]!);
  }
  expect(opacity(16)).toEqual(opening);
  expect(opacity(1)).toEqual(far);
});

it('identifies the signs and lines in the plain key', () => {
  const labels = viewKey(valueOf(bareView('bare'))!).map(k => k.label).join(' ').toLowerCase();
  for (const term of ['sun', 'planet', 'moon', 'ship', 'orbit', 'belt', 'cross', 'square']) expect(labels).toContain(term);
});
