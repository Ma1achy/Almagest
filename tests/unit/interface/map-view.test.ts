import { inks, mapColours } from './map-ink';
import { expect, it } from 'vitest';
import { MILKY_WAY_SCENARIO_ID } from '../../../src/makers/galaxy/milky-way';
import { GREEN, measure } from '../../../src/ui/screen';
import { KIND_ICON, KIND_LABEL, MAP_KINDS } from '../../../src/ui/chart';
import { placeAt } from '../../../src/engine/way';
import { craftRadius } from '../../../src/ui/map-targets';
import { Glass } from '../../../src/ui/glass';
import { brackets, toDots } from '../../../src/ui/over';
import { cameraFocalPx, cameraPlace, cameraRotationMatrix, mat3ToQuat } from '../../../src/core/camera';
import { convert } from '../../../src/core/frames';
import { Pilot, STILL } from '../../../src/ui/controls/pilot';
import { add, facing, len, turned, unit, type Rows, type V3 } from '../../../src/ui/travel';
import { starsRound } from './held-stars';
import { rig } from './rig';
import { scenePoint } from '../../../src/ui/map-targets';
import { KEPT } from '../universe-fake';

/** Galaxies as the universe would answer with them: the map has no list of its own to fall back on. */
function withGalaxies(r: ReturnType<typeof rig>) {
  const e = r.engine, flown: (number | undefined)[] = [];
  const names = [...Array(8).keys()].map(i => ({ key: 'g' + i, kind: 'spiral', where: { galaxy: KEPT[i % KEPT.length]!.at },
    sceneAt: [3 * Math.cos(i), 3 * Math.sin(i), i % 3 - 1] as V3 }));
  Object.assign(r.session, { universe: { ready: true, stage: { key: 'home' }, halt() {},
    targets: () => names.map(g => { const q = e.project(scenePoint(e, g.sceneAt)); return { ...g, x: q?.[0] ?? -1, y: q?.[1] ?? -1, size: 5 }; }),
    flyTo: async (_: unknown, share?: number) => { flown.push(share); return null; }, record: async () => null } });
  return flown;
}

function begun(scene: string) { const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene(scene); r.run(20); r.m.wake(); r.m.act('map'); r.engine.toStep(1); r.m.wake(); return r; }
it('1. keeps map and player as two independent cameras switched at once by M', () => {
  const r = rig(720, 450), e = r.engine, c = r.session.camera;
  r.m.attach(e); e.loadScene('system:1719'); r.run(5); r.m.wake();
  r.m.turn('fly');
  e.look(140, -60); r.run(.5, { forward: 1, right: .4 });
  const playerSnap = structuredClone(c), playerPlace = cameraPlace(c, r.session.flightFrames());

  r.hold('KeyM');
  expect(e.mapped).toBe(true);
  expect(e.trip).toBeNull();
  expect(e.you()).not.toBeNull();

  e.look(180, -90);
  e.look(120, 60, true);
  e.approach(-.5); r.run(.5);
  r.m.turn('fly');
  expect(e.mode).toBe('fly');
  r.run(.5, { forward: 1, up: .5 });
  e.zoom(.5);
  const mapSnap = structuredClone(c), lens = r.session.obs.focalLengthM;
  expect(cameraPlace(c, r.session.flightFrames()).offset).not.toEqual(playerPlace.offset);

  r.hold('KeyM');
  expect(e.mapped).toBe(false);
  expect(e.trip).toBeNull();
  expect(r.m.mode).toBe('fly');
  expect(c).toEqual(playerSnap);

  e.look(-75, 30);
  const movedPlayer = structuredClone(c);
  r.hold('KeyM');
  expect(e.mapped).toBe(true);
  expect(e.trip).toBeNull();
  expect(e.mode).toBe('fly');
  expect(c.flyPos).toEqual(mapSnap.flyPos);
  expect(c.flyQuat).toEqual(mapSnap.flyQuat);
  expect(c).toEqual(mapSnap);
  expect(r.session.obs.focalLengthM).toEqual(lens);

  r.hold('KeyM');
  expect(c).toEqual(movedPlayer);
});

it('2. turns, zooms, pans and flies freely across all sizes without waiting for steps: planet, orbit, moons, system, stars near, galaxy, galaxies', () => {
  let r = rig(720, 450), planetId = '';
  for (let seed = 1; seed <= 40 && !planetId; seed++) {
    r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene('system:' + seed); r.run(2);
    const sm = r.engine.systemMap()!;
    const withMoon = sm.bodies.find(b => b.kind === 'planet' && sm.orbits.some(o => o.kind === 'moon' && o.about === b.id));
    if (withMoon) planetId = withMoon.id;
  }
  expect(planetId).not.toBe('');
  const e = r.engine, c = r.session.camera;
  Object.assign(r.session.renderer, { heldStars: () => starsRound(r) });
  withGalaxies(r);
  e.goAtOnce({ id: planetId, name: e.sphereName(planetId), distance: 0 });
  r.m.act('map');
  expect(e.trip).toBeNull();
  e.toStep(0);
  expect(e.trip).toBeNull();
  e.look(80, -70);
  r.draw();
  const hasInk = (set: Set<number>) => r.dots.data.some(px => set.has(px));
  expect(2 * e.size(planetId) * c.height).toBeGreaterThan(.35 * c.height);
  expect(hasInk(inks(r.engine, 'planet')), 'planet orbit visible at planet').toBe(true);
  expect(hasInk(inks(r.engine, 'moon')), 'moons visible at planet').toBe(true);
  expect(hasInk(inks(r.engine, 'star')), 'system star/outer orbits visible at planet').toBe(true);

  e.zoom(1); e.toStep(0);
  const startDist = e.project(e.sphere(planetId)!.position)![2];
  for (let i = 0; i < 20; i++) { e.approach(.25); r.run(.2); }
  const closeDist = e.project(e.sphere(planetId)!.position)![2];
  expect(closeDist).toBeLessThan(startDist * .15);

  while (e.distanceToSystem() < 12 * 9.4607304725808e15) { e.approach(-.8); r.run(.25); }
  const saidStars: string[] = [], origText = r.dots.text.bind(r.dots);
  r.dots.text = ((t: string, x: number, y: number, col?: number) => { saidStars.push(t); return origText(t, x, y, col); }) as typeof r.dots.text;
  r.draw();
  expect(e.starsAround().some(s => s.name && saidStars.includes(s.name)), 'nearby stars shown without step button').toBe(true);

  while (e.distanceToSystem() < 6e5 * 9.4607304725808e15) { e.approach(-.9); r.run(.25); }
  r.m.turn('fly');
  r.run(.5, { forward: -1, right: .5 });
  saidStars.length = 0;
  r.draw();
  const gals = e.galaxiesAround().filter(g => g.at);
  expect(gals.length).toBeGreaterThan(3);
  expect(gals.some(g => saidStars.includes(g.name)), 'surrounding galaxies named').toBe(true);
  expect(e.system, 'home star system preserved while flying in map').not.toBeNull();
});

it('3. lays marks and lines with the exact camera of the shown picture (< 0.5 px error while turning 5 deg/frame, including Pilot settle and held/saturated frames)', () => {
  const W = 1440, H = 900, r = rig(W, H), e = r.engine, c = r.session.camera;
  c.width = W; c.height = H;
  r.m.attach(e); e.loadScene('system:1719'); r.run(5);
  r.m.turn('fly'); r.m.rest(); r.m.settings.marks = 0;
  const targetId = e.record!.bodies.filter(b => b.kind === 'planet').at(-1)!.id;
  const targetPos = () => e.sphere(targetId)!.position;

  const eye0 = convert(cameraPlace(c, r.session.flightFrames()), e.system!.frame).offset as V3;
  const toTarget = unit(add(targetPos(), eye0, -1));
  const straight = facing(toTarget, [0, 0, 1]);
  const camRows = straight.map(row => turned(turned(row, straight[0], .037), straight[1], 35 * Math.PI / 180)) as Rows;
  c.flyQuat = mat3ToQuat(camRows.flat());

  const desc = e.describeBody(targetId);
  r.m.mapPick = { id: targetId, name: e.sphereName(targetId), what: desc.what, mapKind: desc.mapKind, distance: e.fromYou(targetId) };

  let saturated = false, held = false;
  let canvasBodyPx: [number, number] | null = null;
  const projectWith = (cam: typeof c): [number, number] | null => {
    const place = convert(cameraPlace(cam, r.session.flightFrames()), e.system!.frame).offset as V3;
    const m = cameraRotationMatrix(cam), d = add(targetPos(), place, -1), z = -(m[6]! * d[0] + m[7]! * d[1] + m[8]! * d[2]);
    if (!(z > 0)) return null;
    const f = cameraFocalPx(cam) * (cam.digitalZoom ?? 1);
    return [cam.width / 2 + (m[0]! * d[0] + m[1]! * d[1] + m[2]! * d[2]) / z * f, cam.height / 2 + (m[3]! * d[0] + m[4]! * d[1] + m[5]! * d[2]) / z * f];
  };
  Object.assign(r.session.renderer, {
    isGpuQueueSaturated: () => saturated,
    showSystem: () => {},
    render: (_scene: unknown, cam: typeof c) => {
      if (!held) canvasBodyPx = projectWith(cam);
      return { held, hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0, dynamicPrimCount: 0 }, activeSplatCount: 0 };
    },
  });

  const frameCenterPx = (around: [number, number]): [number, number] => {
    let sx = 0, sy = 0, n = 0;
    const bx0 = Math.max(0, Math.floor(around[0] - 9)), bx1 = Math.min(W - 1, Math.ceil(around[0] + 9));
    const by0 = Math.max(0, Math.floor(around[1] - 9)), by1 = Math.min(H - 1, Math.ceil(around[1] + 9));
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
      if (r.dots.data[y * W + x] === GREEN) { sx += x + .5; sy += y + .5; n++; }
    }
    expect(n).toBeGreaterThan(20);
    return [sx / n, sy / n];
  };

  const pilot = new Pilot({
    step: (v, dt, trial) => e.step(v, dt, trial),
    own: () => e.beside(),
    fresh: () => r.session.markDirty(),
  }, () => r.session.camera);

  const stepRad = (5 * Math.PI) / 180;
  let now = 100;
  let checkedFrames = 0;
  for (let frame = 0; frame < 16; frame++) {
    now += 16.67;
    saturated = frame === 5 || frame === 11;
    held = frame === 7;
    const half = { ...STILL, turn: [stepRad / 2 / .0024, 0] as const };
    const before = cameraRotationMatrix(c).slice(6);
    const angle = () => Math.acos(before.reduce((sum, v, i) => sum + v * cameraRotationMatrix(c)[6 + i]!, 0));
    pilot.frame({
      frame: (_t, each) => each(half),
      ahead: () => ({ move: half, dt: .004 }),
    }, now, true);
    expect(angle()).toBeCloseTo(stepRad, 8);
    r.session.markDirty();
    r.session.frame(now);
    r.draw();
    pilot.settle();
    r.draw();
    expect(angle()).toBeCloseTo(stepRad / 2, 8);
    if (canvasBodyPx && canvasBodyPx[0] > 40 && canvasBodyPx[0] < W - 40 && canvasBodyPx[1] > 40 && canvasBodyPx[1] < H - 40) {
      const markPx = frameCenterPx(canvasBodyPx);
      const err = Math.hypot(markPx[0] - canvasBodyPx[0], markPx[1] - canvasBodyPx[1]);
      expect(err, `frame ${frame} (saturated=${saturated}, held=${held})`).toBeLessThan(.5);
      checkedFrames++;
    }
    e.step(half, .004);
  }
  expect(checkedFrames).toBeGreaterThan(8);
});

it('4. gives each body its own colour and each of the 6 kinds its own icon, orders orbit points along motion, and shows the legend on demand', () => {
  expect(MAP_KINDS).toEqual(['star', 'planet', 'moon', 'dwarf', 'comet', 'ship']);
  expect(new Set(MAP_KINDS.map(k => KIND_ICON[k])).size).toBe(6);
  expect(KIND_LABEL.dwarf).toBe('Dwarf world');
  expect(KIND_LABEL.ship).toBe('Ship');

  let r = rig(720, 450), foundShips = false;
  for (let seed = 1; seed <= 80 && !foundShips; seed++) {
    r = rig(720, 450); r.m.attach(r.engine);
    r.engine.setCommon({ peoples: 1 });
    r.engine.loadScene('system:' + seed);
    if (r.engine.shipsAround().length > 0) foundShips = true;
  }
  expect(foundShips).toBe(true);
  const e = r.engine, sm0 = e.systemMap()!;
  expect(new Set(mapColours(e).values()).size).toBe(mapColours(e).size);
  expect(sm0.orbits.some(o => o.kind === 'ship')).toBe(true);
  for (const orbit of sm0.orbits) {
    expect(orbit.points.at(-1)).toEqual(orbit.points[0]);
    expect(orbit.at(0)).toEqual(orbit.points[0]);
  }
  for (const ship of e.shipsAround()) {
    const actual = placeAt(ship.place, r.session.clock.now, 1);
    const expected = add(sm0.bodies.find(b => b.id === ship.about)!.at, [...actual.offset]);
    expect(len(add(ship.at, expected, -1))).toBeLessThan(.01);
  }
  const planetOrbit = sm0.orbits.find(o => o.kind === 'planet')!;
  const bodyNow = e.sphere(planetOrbit.id)!.position;
  expect(len(add(planetOrbit.points[0]!, bodyNow, -1))).toBeLessThan(1);
  e.setMoment(r.session.clock.now + BigInt(600) * BigInt(1e9));
  const bodyNext = e.sphere(planetOrbit.id)!.position;
  const dAhead = len(add(planetOrbit.points[1]!, bodyNext, -1));
  const dBehind = len(add(planetOrbit.points[planetOrbit.points.length - 2]!, bodyNext, -1));
  expect(dAhead).toBeLessThan(dBehind);

  r.m.wake(); r.m.act('map');
  expect(r.m.mapLegend).toBe(false);
  const said: string[] = [], realText = r.dots.text.bind(r.dots);
  r.dots.text = ((t: string, x: number, y: number, col?: number) => { said.push(t); return realText(t, x, y, col); }) as typeof r.dots.text;
  r.draw();
  expect(said).toContain('Legend');
  expect(said).not.toContain('Dwarf world');
  r.press('map-legend');
  expect(r.m.mapLegend).toBe(true);
  said.length = 0; r.draw();
  for (const k of MAP_KINDS) expect(said).toContain(KIND_LABEL[k]);
  r.press('map-legend');
  expect(r.m.mapLegend).toBe(false);
  const ship = e.shipsAround()[0]!;
  r.m.mapPick = { ship, name: ship.name, mapKind: 'ship', distance: 0 };
  r.m.goPick();
  expect(e.mapped).toBe(true);
  r.press('journey-now');
  expect(e.trip).toBeNull();
  const distance = e.project(ship.at)![2];
  expect(Math.abs(distance - e.fit(craftRadius(ship), .6))).toBeLessThan(.01);
});

it('5. draws latitude and longitude lines with names only while the globe fills a good part of the picture, and never piles names up', () => {
  const r = begun('system:1719'), e = r.engine;
  e.toStep(0);
  const g = e.globe();
  expect(g.lines.some(l => l.kind === 'lat' && l.name === 'Equator')).toBe(true);
  expect(g.lines.some(l => l.kind === 'lon' && l.name === '0°')).toBe(true);
  expect(g.lines.some(l => l.kind === 'lon' && l.name === '90° E')).toBe(true);
  expect(g.lines.some(l => l.kind === 'lon' && l.name === '90° W')).toBe(true);

  const boxes: { text: string; x: number; y: number; w: number; h: number }[] = [];
  const realText = r.dots.text.bind(r.dots);
  r.dots.text = ((t: string, x: number, y: number, col?: number) => {
    boxes.push({ text: t, x, y, w: measure(t), h: 10 });
    return realText(t, x, y, col);
  }) as typeof r.dots.text;
  r.m.rest(); r.m.mapPick = null; r.draw();
  expect(boxes.some(b => b.text === 'Equator' || b.text.endsWith('° N') || b.text.endsWith('° S'))).toBe(true);
  expect(boxes.some(b => b.text === '0°' || b.text === '180°' || b.text.endsWith('° E') || b.text.endsWith('° W'))).toBe(true);

  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]!, b = boxes[j]!;
    const overlaps = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    expect(overlaps, `"${a.text}" vs "${b.text}"`).toBe(false);
  }

  while (2 * e.globe().radiusPx >= .25 * Math.min(r.session.camera.width, r.session.camera.height)) { e.approach(-.2); r.run(.2); }
  boxes.length = 0; r.draw();
  expect(boxes.some(b => b.text === 'Equator' || /^[0-9]+°( [NSEW])?$/.test(b.text))).toBe(false);

  e.toStep(1);
  const all = e.targets();
  expect(all.length).toBeGreaterThan(2);
  const starT = all.find(t => t.mapKind === 'star')!, planetT = all.find(t => t.mapKind === 'planet')!, otherT = all.find(t => t.id !== starT.id && t.id !== planetT.id)!;
  e.targets = () => [
    { ...otherT, name: 'LesserBody', mapKind: 'comet', sun: false, at: [720, 450] },
    { ...planetT, name: 'ChosenWorld', mapKind: 'planet', sun: false, at: [720, 450] },
    { ...starT, name: 'BrightSun', mapKind: 'star', sun: true, at: [720, 450] },
  ];
  r.m.mapPick = { id: planetT.id, name: 'ChosenWorld', mapKind: 'planet', distance: 1e9 };
  boxes.length = 0; r.draw();
  expect(boxes.some(b => b.text === 'ChosenWorld')).toBe(true);
  expect(boxes.some(b => b.text === 'BrightSun')).toBe(true);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]!, b = boxes[j]!;
    expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
  }
});

it('6. marks a pressed thing and tells what it is, keeps a solid/dashed sky frame after leaving the map, and asks on second press: at once or trajectory', () => {
  const r = rig(720, 450), e = r.engine, c = r.session.camera;
  r.m.attach(e); e.loadScene('system:1719'); r.run(5); r.m.wake();
  const planets = e.record!.bodies.filter(b => b.kind === 'planet');
  const homeId = planets[0]!.id, destId = planets.at(-1)!.id;
  e.goAtOnce({ id: homeId, name: e.sphereName(homeId), distance: 0 });

  r.m.act('map'); e.toStep(1);
  const camBeforeClick = structuredClone(c);
  const destTarget = e.targets().find(t => t.id === destId)!;
  expect(destTarget.at).not.toBeNull();
  r.m.point(destTarget.at!);
  expect(r.m.mapPick?.id).toBe(destId);
  expect(r.m.mapPick?.what).toMatch(/,/);
  expect(r.m.journey!.list).toBeNull();
  expect(e.mapped).toBe(true);
  expect(e.trip).toBeNull();
  expect(c).toEqual(camBeforeClick);

  const said: string[] = [], realText = r.dots.text.bind(r.dots);
  r.dots.text = ((t: string, x: number, y: number, col?: number) => { said.push(t); return realText(t, x, y, col); }) as typeof r.dots.text;
  r.draw();
  expect(said).toContain(destTarget.name);
  expect(said).toContain(r.m.mapPick!.what!);

  r.m.act('map');
  expect(e.mapped).toBe(false);
  expect(r.m.mapPick?.id).toBe(destId);

  const homeBall = e.sphere(homeId)!, destBall = e.sphere(destId)!;
  const toDest = unit(add(destBall.position, homeBall.position, -1));
  const putPlayer = (eyePos: V3) => {
    const look = unit(add(destBall.position, eyePos, -1));
    const up: V3 = Math.abs(look[2]) > .95 ? [0, 1, 0] : [0, 0, 1];
    const stage = e.system!.frame, scenePos = convert({ frame: stage, cell: [0, 0, 0], offset: eyePos }, r.session.flightFrames().scene).offset as V3;
    c.mode = 'fly';
    Object.assign(c, { flyPos: scenePos, place: { at: { frame: stage, cell: [0, 0, 0], offset: eyePos }, flyPos: [...scenePos] }, flyQuat: mat3ToQuat(facing(look, up).flat()) });
  };
  const topEdgeRuns = () => {
    const scr = e.pickScreen(r.m.mapPick!)!;
    // The frame's own rounding (map-mark.ts edges), so a hair below a half does not move it.
    const half = (v: number) => Math.round(2 * v) / 2;
    const cx = Math.round(half(scr[0] * 720 / c.width - .5));
    const yTop = Math.floor(half(scr[1] * 450 / c.height - .5)) - 7;
    let lit = 0, gaps = 0, prev = false;
    for (let x = cx - 7; x <= cx + 7; x++) {
      const on = r.dots.data[yTop * 720 + x] === GREEN;
      if (on) lit++; else if (prev) gaps++;
      prev = on;
    }
    return { lit, gaps };
  };

  r.m.rest();
  putPlayer(add(homeBall.position, toDest, homeBall.radiusM + e.surfaceHeight(homeBall, toDest) + 10));
  expect(e.groundHides(r.m.mapPick!)).toBe(false);
  said.length = 0; r.draw();
  expect(said).toContain(destTarget.name);
  const solid = topEdgeRuns();
  expect(solid.lit).toBe(15);
  expect(solid.gaps).toBe(0);

  putPlayer(add(homeBall.position, toDest, -(homeBall.radiusM + e.surfaceHeight(homeBall, unit(add(homeBall.position, destBall.position, -1))) + 10)));
  expect(e.groundHides(r.m.mapPick!)).toBe(true);
  said.length = 0; r.draw();
  expect(said).toContain(destTarget.name);
  const dashed = topEdgeRuns();
  expect(dashed.lit).toBeGreaterThan(4);
  expect(dashed.lit).toBeLessThan(12);
  expect(dashed.gaps).toBeGreaterThanOrEqual(2);

  r.m.wake(); r.m.act('map'); e.toStep(1);
  const destNow = e.targets().find(t => t.id === destId)!;
  r.m.hands.use('touch');
  const glass = Object.assign(Object.create(Glass.prototype), { m: r.m, ask() {} });
  glass.struck('centre', destNow.at!);
  expect(r.m.journey!.list).not.toBeNull();
  expect(r.m.journey!.list!.ways.length).toBeGreaterThan(0);
  said.length = 0; r.draw();
  expect(said).toContain('Go at once');

  r.press('journey-now');
  expect(e.mapped).toBe(false);
  expect(e.trip).toBeNull();
  expect(e.nearest()!.id).toBe(destId);

  r.m.wake(); r.m.act('map'); e.toStep(1);
  const homeNow = e.targets().find(t => t.id === homeId)!;
  r.m.point(homeNow.at!);
  expect(r.m.journey!.list).toBeNull();
  r.m.hands.use('keys');
  glass.struck('pick', homeNow.at!);
  const offer = r.m.journey!.list;
  glass.struck('centre', homeNow.at!);
  expect(r.m.journey!.list).toBe(offer);
  expect(r.m.journey!.list).not.toBeNull();
  r.draw();
  r.press('journey-way-0');
  expect(e.mapped).toBe(false);
  expect(e.trip).not.toBeNull();
});

it('flies locally after leaving orbit and preserves a free view through resize', () => {
  const r = begun('system:1719'), e = r.engine;
  e.toStep(0);
  const id = e.mapWorld, world = e.sphere(id)!;
  r.m.turn('fly');
  r.run(.1, { right: .1 });
  const position = () => convert(cameraPlace(r.session.camera, r.session.flightFrames()), e.system!.frame).offset;
  const first = position(), height = len(add(first, world.position, -1)) - world.radiusM;
  e.approach(.15);
  const second = position(), step = len(add(first, second, -1));
  expect(step).toBeGreaterThan(0);
  expect(step).toBeLessThan(height);
  r.m.turn('orbit');
  e.look(15, -35);
  const pose = position();
  e.fitMap();
  expect(position()).toEqual(pose);
});

it('uses the accepted size, camera and time for a map body, its mark and its orbit', () => {
  const r = begun('system:1719'), e = r.engine, s = r.session, c = s.camera;
  const { width, height } = c, d = r.dots, w = width - 27, h = height - 13;
  d.spanW -= .6; d.spanH -= .3;
  let held = false;
  Object.assign(s.renderer, {
    drawnSize: { width: w, height: h },
    isGpuQueueSaturated: () => false,
    render: () => ({ held, hierarchy: { spawnsThisFrame: 0 }, starfield: { baseStarCount: 0, dynamicPrimCount: 0 }, activeSplatCount: 0 }),
  });
  const id = e.targets().find(t => t.mapKind === 'planet' && t.at)!.id;
  const pick = { id, name: e.called(id), distance: 0 };
  c.digitalZoom = 1.17;
  for (let i = 0; i < 10; i++) {
    e.look(5 * Math.PI / 180 / .006, 0);
    s.markDirty(); s.frame(100 + i * 32);
    const m = cameraRotationMatrix(c), eye = convert(cameraPlace(c, s.flightFrames()), e.system!.frame).offset;
    const v = add(e.sphere(id)!.position, eye, -1);
    const dot = (k: number) => v[0] * m[k]! + v[1] * m[k + 1]! + v[2] * m[k + 2]!;
    const scale = -cameraFocalPx({ ...c, width: w, height: h }) * c.digitalZoom / dot(6);
    const x = w / 2 + scale * dot(0), y = h / 2 + scale * dot(3);
    e.look(20, 10);
    e.setMoment(s.clock.now + 86400n * 1000000000n);
    held = true;
    s.markDirty(); s.frame(116 + i * 32);
    held = false;
    const line = e.systemMap()!.orbits.find(o => o.id === id)!;
    const [px, py] = toDots(d, e, e.pickScreen(pick)!);
    d.clear(); brackets(d, px, py, 9, 9 * .85, 4.5);
    let xSum = 0, ySum = 0, count = 0;
    for (let j = Math.floor(py - 12); j <= py + 12; j++) for (let k = Math.floor(px - 12); k <= px + 12; k++) {
      if (d.data[j * d.w + k] === GREEN) { xSum += k + .5; ySum += j + .5; count++; }
    }
    expect(count).toBeGreaterThan(20);
    expect(Math.hypot(xSum / count - x * d.spanW / w, ySum / count - y * d.spanH / h)).toBeLessThan(.5);
    for (const q of [e.pickScreen(pick)!, e.project(line.points[0]!)!, e.targets().find(t => t.id === id)!.at!]) {
      expect(Math.hypot(q[0] - x, q[1] - y)).toBeLessThan(.5);
      const [u, v] = toDots(d, e, q);
      expect(Math.hypot((u + .5) * w / d.spanW - x, (v + .5) * h / d.spanH - y)).toBeLessThan(.5);
    }
  }
});

it('offers both ways to a galaxy, the flight and at once, with no invented orbital preview', () => {
  const r = rig(720, 450), e = r.engine;
  r.m.attach(e); e.loadScene(MILKY_WAY_SCENARIO_ID); r.run(2);
  const flown = withGalaxies(r);
  r.m.wake(); r.m.act('map'); e.toStep(1); r.m.wake();
  const galaxy = e.galaxiesAround()[0]!;
  const pick = { galaxy, name: galaxy.name, distance: galaxy.distance };
  r.m.mapPick = pick; r.m.goPick();
  expect(r.m.journey!.list!.lines).toEqual([]);
  r.press('journey-way-0');
  expect(e.mapped).toBe(false);
  r.m.map(); r.m.mapPick = pick; r.m.goPick(); r.press('journey-now');
  expect(e.mapped).toBe(false);
  expect(flown).toEqual([0, 1]);
});

it('keeps a mark through camera changes and drops it on entering a different system', () => {
  const r = begun('system:1719');
  r.m.press('right');
  expect(r.m.mapPick?.id).toBeTruthy();
  r.m.map();
  expect(r.m.mapPick?.id).toBeTruthy();
  r.engine.loadScene('system:7');
  expect(r.m.mapPick).toBeNull();
});

it('keeps the legend, selected name and details apart on a narrow map', () => {
  const r = rig(260, 563), e = r.engine;
  r.session.camera.width = 780; r.session.camera.height = 1689;
  r.m.attach(e); e.loadScene('system:1719'); r.run(5); r.m.map();
  const name = 'Selected world', what = 'Moon with a sea, 1234 km across';
  r.m.mapPick = { id: e.mapWorld, name, what, distance: 0, mapKind: 'moon' };
  r.press('map-legend');
  const boxes: { t: string; x: number; y: number }[] = [], text = r.dots.text.bind(r.dots);
  r.dots.text = (t, x, y, c, k) => {
    boxes.push({ t, x, y });
    return text(t, x, y, c, k);
  };
  r.draw();
  for (const t of [name, what]) {
    const b = boxes.find(x => x.t === t)!;
    expect(b).toBeTruthy();
    for (const kind of MAP_KINDS) {
      const key = boxes.find(x => x.t === KIND_LABEL[kind])!;
      expect(b.x >= key.x + measure(key.t) || b.y >= key.y + 10 || key.y >= b.y + 10).toBe(true);
    }
  }
});

it('selects the named Sun and the centre of the galaxy at their drawn positions', () => {
  const r = begun(MILKY_WAY_SCENARIO_ID), e = r.engine;
  const before = structuredClone(r.session.camera);
  for (const [at, name, what] of [[e.sun!, 'Sun', 'Star'], [e.heart, e.name(), 'Galaxy centre']] as const) {
    const p = e.project(at)!;
    r.m.point([p[0], p[1]]);
    expect(r.m.mapPick).toMatchObject({ name, what });
    expect(e.pickScreen(r.m.mapPick!)).toEqual([p[0], p[1]]);
    expect(r.m.journey!.list).toBeNull();
    expect(r.session.camera).toEqual(before);
    r.m.point([p[0], p[1]]);
    expect(r.m.journey!.list?.name).toBe(name);
    r.m.esc();
  }
});
