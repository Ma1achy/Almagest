import { townSurvey } from '../../../../../src/makers/built/settlements/town/survey';
import type { WorldCivilisation } from '../../../../../src/makers/built/settlements/world';
import { expect, it, vi } from 'vitest';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { sorted } from '../../../../../src/engine/simulate/solid/geometry/bodies';
import { Space } from '../../../../../src/engine/simulate/solid/space';
import { advance, STAND, STEPS, STILL, visitor } from '../../../../../src/engine/simulate/solid/visitor';
import { failed, succeeded } from '../../../../../src/core/result';
import type { TownPlot } from '../../../../../src/makers/built/settlements/town';
import buildings from '../../../../../src/makers/built/towns/buildings/plug';
import { passagesOf } from '../../../../../src/makers/built/towns/buildings/passages';
import { makeHouse } from '../../../../../src/makers/built/towns/buildings/house';
import type { FaceName, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { SECOND, YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { add, unit } from '../../../../../src/core/math/vec';
import { placedShapes } from '../../../../../src/engine/simulate/solid/placed-shape';
import { contactFor } from '../../../../../src/engine/render/settlements/contact';
import { plotExtent, plottedBuildings, PLOT_BUILDING, type PlotCell } from '../../../../../src/engine/render/settlements/building';
import { makeTestEye, sampleLevels } from '../../../engine/render/level/sample';
import { serviceAt } from '../../../../../src/makers/built/towns/buildings/service';
import type { ChangeRecord } from '../../../../../src/names/change/record';

const fixture = {
  seed: 101, how: { ...NONE, peoples: 1 },
  address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'AC2' }),
};
const site = fixture.address + '>thing region/2/settlement/7';
const address = site + '/bldg/p0-0';
const ring = [[0, 0], [12, 0], [12, 10], [0, 10]] as const;
const plot: TownPlot = {
  id: site + '/plot/p0-0', blockId: site + '/block/p0-q0', ring, centre: [6, 5],
  areaM2: 120, elevationM: 25, frontEdgeIndex: 0, use: 'home', wealth: 0.5, trade: 0, residents: 5,
  workers: 0, storeys: 2, builtYear: 0, goneYear: null, why: 'House on the first settlement plot',
  building: { id: address, plotId: site + '/plot/p0-0', architectureWayId: 'five-foot', planKind: 'house', wallMaterial: 'brick',
    roofForm: 'gable', footprint: ring, baseElevationM: 25, heightM: 7, storeys: 2, wealth: 0.5, repair: 1, rooms: null },
};
const body = { heightM: 1.7, doorWidthM: 0.9, doorHeightM: 1.9, minRoomM2: 12, stepRiseM: 0.19 };
const built = 40n * YEAR_STEPS;
const abandoned = 50n * YEAR_STEPS;
const best = abandoned - SECOND;
const ruin = best + 1000n * YEAR_STEPS;

const stuff = {
  stuff: ({ id }: { id: string }) => {
    const answer = stuffById(id);
    return answer.ok ? answer : failed({ kind: 'part-not-in-yet', what: id });
  },
};

it('reads the same seeded house before abandonment and a thousand years later', async () => {
  const plotsAt = vi.fn((moment: bigint) => ({ foundedYear: 40, plots: [plot], moment }));
  const survey = vi.fn((moment: bigint) => {
    const formerSite = { address: site, moment: best };
    const settlements = moment < abandoned ? { sites: [{ address: site, moment }] } : {
      sites: [], beforeAbandonment: { moment: best },
      ruins: [{ address: site, formerSite, abandonedYear: 50 }],
    };
    return succeeded({ record: { originMoment: 0n, fall: { years: 50 } }, snapshot: { moment }, regions: [{ centreDir: [1, 0, 0], grid: { stepM: 30 },
      settlements, town: (at: { moment: bigint }) => plotsAt(at.moment) }] });
  });
  const readers = {
    peoples: (moment: bigint) => ({ people: { fall: { years: 50 }, originMoment: 0n, baseRecord: { body },
      causes: { gravityMs2: 9.8, radiusM: 6_371_000 } }, town: async (address: string) => {
        const answer = survey(moment);
        return townSurvey(answer.value as unknown as WorldCivilisation, address);
      } }),
    life: () => ({ web: () => succeeded({ cover: { share: 0.6, heightM: 0.3 }, species: [
      { record: { role: 'producer', id: 'grass' }, densityPerM2: 4 },
      { record: { role: 'eater', id: 'grazer' }, densityPerM2: 1 },
    ] }) }),
    climate: () => ({ at: () => succeeded({ soilWetness: 0.7 }) }),
    substances: () => stuff,
    ground: () => ({ radiusM: 6_371_000, at: () => succeeded({ reliefM: 30, figureRiseM: 0 }) }),
    changes: () => ({ records: [] }),
  };
  const take = (async (face: FaceName) => {
    const reader = readers[face as keyof typeof readers];
    return reader ? succeeded({ of: async ({ moment }: { moment: bigint }) => succeeded(reader(moment)) })
      : failed({ kind: 'not-in-yet', face, asker: 'fixture' });
  }) as Take;
  const face = await buildings.gives.buildings.open(take, fixture);
  const last = await face.of({ address, moment: ruin });
  expect(last).toMatchObject({ ok: true, value: { regrowth: succeeded({
    coverShare: 0.6, heightM: 0.3, producers: [{ id: 'grass', densityPerM2: 4 }],
  }) } });
  const first = await face.of({ address, moment: best });
  expect(first).toMatchObject({ ok: true, value: { design: 'five-foot', repairShare: 1, rooms: [{ id: 'front-room' }, { id: 'room-1' }] } });
  expect(first).toMatchObject({ ok: true, value: { placement: { originM: [0, 0, 30] }, site: { radiusM: 6_371_000 } } });
  expect(last).toMatchObject({ ok: true, value: { design: 'five-foot', repairShare: 0, rooms: [],
    losses: { cover: 1, timber: 1, floor: 1 }, seed: first.ok ? first.value.seed : NaN } });
  const data = (answer: typeof first) => answer.ok ? { ...answer.value, at: undefined } : answer;
  expect(data(last)).toEqual(data(await face.of({ address, moment: ruin })));
  expect(data(first)).toEqual(data(await face.of({ address, moment: best })));
  if (!first.ok || !last.ok) return;
  const spot = { direction: [0, 0, 1] as [number, number, number], cellM: 0.20 };
  const intact = first.value.at(spot), ruined = last.value.at(spot);
  expect(intact.ok).toBe(true);
  expect(ruined.ok).toBe(true);
  if (!intact.ok || !ruined.ok) return;
  const triangleCount = (meshes: typeof intact.value.meshes) => meshes.reduce((count, mesh) => count + mesh.triangles, 0);
  expect(triangleCount(ruined.value.meshes)).toBeLessThan(triangleCount(intact.value.meshes));
  expect(survey.mock.calls.flat()).toEqual([ruin, best, ruin, best]);
  expect(plotsAt.mock.calls.flat()).toEqual([best, best, best, best]);
});

it('gives the flight usable treads and leaves its ceiling aperture open', () => {
  const answer = makeHouse({ ...fixture, plot, body, gravityMS2: 9.8, wet: 0.7, built, abandoned, moment: best }, stuff);
  expect(answer.ok).toBe(true);
  if (!answer.ok) return;
  const { building } = answer.value;
  const [flight] = building.stairs;
  expect(flight).toMatchObject({ from: 'front-room', to: 'room-1', widthM: body.doorWidthM });
  expect(flight!.stepRiseM).toBeLessThanOrEqual(body.stepRiseM);
  expect(passagesOf(building)).toEqual([
    [building.doors[0]!.atM, building.rooms[0]!.centreM],
    [building.rooms[0]!.centreM, ...flight!.points, building.rooms[1]!.centreM],
  ]);
  const lower = flight!.points[0]!, upper = flight!.points.at(-1)!;
  const halfwayM = (lower[1] + upper[1]) / 2;
  expect(building.solids.filter(solid => solid.form === 'box' && solid.what === 'upper floor'
    && Math.abs(solid.c[0] - lower[0]) < solid.half[0] && Math.abs(solid.c[1] - halfwayM) < solid.half[1])).toEqual([]);
  expect(building.rooms[1]!.areaM2).toBeLessThan(building.rooms[0]!.areaM2);
  expect(building.rooms[1]!.areaM2).toBeGreaterThan(body.minRoomM2);
});

it('refuses a wall that would crush under its own weight', () => {
  const answer = makeHouse({ ...fixture, plot, body, gravityMS2: 1e6, wet: 0.7, built, moment: best }, stuff);
  expect(answer).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'wall bearing' } });
});

it.each([best, ruin])('walks through the same house mesh at %s ticks', moment => {
  const causes = { ...fixture, plot, body, gravityMS2: 9.8, wet: 0.7, built, abandoned };
  const occupied = makeHouse({ ...causes, moment: best }, stuff);
  const answer = makeHouse({ ...causes, moment }, stuff);
  expect(answer.ok, answer.ok ? undefined : JSON.stringify(answer.error)).toBe(true);
  expect(occupied.ok).toBe(true);
  if (!answer.ok || !occupied.ok) return;
  const home = answer.value.building;
  const picture = home.at({ direction: [0, 0, 1], cellM: 0.08 });
  expect(picture.ok).toBe(true);
  if (!picture.ok) return;
  const radiusOfWorldM = 1e6;
  const space = new Space({ relief: { radiusM: radiusOfWorldM, most: 0, least: 0, cellM: 1, block: 4,
    top: () => 0, heights: (_face, _level, _x, _y, n) => new Float64Array((n + 1) ** 2) } });
  const offsetM = radiusOfWorldM;
  space.puts = picture.value.meshes.map(mesh => ({
    name: address, at: [0, 0, offsetM], r: 20, rows: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], part: 0, what: 'wall',
    bodies: sorted({
      p: Float32Array.from(Array.from(mesh.p).slice(0, 3 * mesh.corners)),
      f: Uint32Array.from(Array.from(mesh.f).slice(0, 3 * mesh.triangles)),
    }),
  }));
  const door = occupied.value.building.doors[0]!;
  const [x, y, z] = door.atM;
  const radiusM = 0.2;
  const capsule = { r: radiusM, tall: body.heightM - 2 * radiusM, up: [0, 0, 1] as [number, number, number] };
  const feetM = offsetM + z + radiusM + 0.01;
  const walker = visitor([x, y - 1, offsetM + STAND], [0, 1, 0]);
  advance({ space, gravity: 9.8 }, walker, 6 * STEPS, () => ({ ...STILL, ahead: 1 }));
  expect(walker.eye[1]).toBeGreaterThan(occupied.value.building.rooms[0]!.centreM[1]);
  if (moment === best) expect(space.sweep([x + door.widthM, y - 1, feetM], [0, 3, 0], capsule)?.what).toBe('wall');
});

it('opens the shared passage overlay only in its debug view', async () => {
  const answer = makeHouse({ ...fixture, plot, body, gravityMS2: 9.8, wet: 0.7, built, abandoned, moment: best }, stuff);
  expect(answer.ok).toBe(true);
  if (!answer.ok) return;
  const { openPassages } = await import('../../../../../src/kinds/built/towns/passages');
  type Host = Parameters<typeof openPassages>[0];
  const reader = vi.fn(async () => succeeded(answer.value.building));
  const take = (async () => succeeded({ of: reader })) as Take;
  let ready!: () => void;
  const waiting = new Promise<void>(resolve => { ready = resolve; });
  const overlay = await openPassages({ take, wake: ready } as Host);
  const levels = overlay.levels({} as Parameters<typeof overlay.levels>[0]);
  const level = levels['buildings/passages']!;
  const parent = { address };
  const eye = { time: best } as Parameters<typeof level.here>[1];
  expect([...level.here(parent, eye)]).toEqual([]);
  expect(reader).not.toHaveBeenCalled();
  const request = { debug: { system: 'buildings/passages' } } as Parameters<NonNullable<typeof overlay.begin>>[0];
  overlay.begin?.(request);
  expect([...level.here(parent, eye)]).toEqual([]);
  await waiting;
  expect([...level.here(parent, eye)]).toHaveLength(1);
  expect(reader).toHaveBeenCalledWith({ address, moment: best });
});

it('places the entrance on the plot’s declared street edge', () => {
  const answer = makeHouse({ ...fixture, plot: { ...plot, frontEdgeIndex: 2 }, body,
    gravityMS2: 9.8, wet: 0.7, built, moment: best }, stuff);
  expect(answer).toMatchObject({ ok: true, value: { building: { placement: { originM: [12, 10, 25], along: [-1, 0] } } } });
});

it('lists the street that serves a plot at the requested visit date', async () => {
  const road = site + '/street/lane-0';
  const plans = vi.fn(async () => succeeded({ infrastructure: () => succeeded({ regions: [{
    towns: [{ town: { address: site, plots: [plot] }, houses: [{ plotId: plot.id, streetId: road }] }],
  }] }) }));
  const take = (async () => succeeded({ of: plans })) as Take;
  const verb = buildings.verbs.find(card => card.name === 'building-plots')!;
  const reading = await verb.answer({ ...fixture, address: fixture.address, moment: best, args: [site], flags: {}, take });
  expect(plans).toHaveBeenCalledWith({ address: fixture.address, moment: best });
  expect(reading).toEqual(succeeded([{ address, use: 'home', storeys: 2, elevationM: 25, street: road }]));
});

it('refines the plot to its house mesh only when the shared tree can draw it', async () => {
  const made = makeHouse({ ...fixture, plot, body, gravityMS2: 9.8, wet: 0.7, built, moment: best }, stuff);
  if (!made.ok) throw new Error(made.error.kind);
  const building = made.value.building;
  const read = vi.fn(async () => succeeded(building));
  const detail = plottedBuildings({ of: read }, () => {});
  const radiusM = 6_371_000;
  const bodyFrame = childFrame(universeFrame(), { id: fixture.address, kind: 'body', unitPc: PC_PER_KM / 1000 });
  const cell = {
    address, plot, region: { centreDir: [0, 0, 1] },
    context: { bodyFrame, world: { causes: { radiusM } } },
  } satisfies PlotCell;
  const world = { roots: ['plot'], levels: {
    plot: { here: () => [cell], size: plotExtent, children: () => [PLOT_BUILDING], flat: () => {} },
    [PLOT_BUILDING]: detail.level,
  } };
  const far = makeTestEye(bodyFrame, [0, 0, radiusM * 100], best);
  expect(sampleLevels(world, far, 2).reading.chosen).toEqual({ plot: 1 });
  expect(read).not.toHaveBeenCalled();
  const near = makeTestEye(bodyFrame, [0, 0, radiusM + 28], best);
  expect(sampleLevels(world, near, 2).reading.chosen).toEqual({ plot: 1 });
  await vi.waitFor(() => expect(detail.late).toEqual([]));
  const { reading, scene } = sampleLevels(world, near, 2);
  expect(read).toHaveBeenCalledWith({ address, moment: best });
  expect(reading.chosen).toEqual({ [PLOT_BUILDING]: 1 });
  expect(scene.patches.count).toBeGreaterThan(36);
});

it('uses dated work to lay floors, open rooms, renew surfaces and rebuild on the same plot', () => {
  const changes = [built, built + SECOND, best, ruin, ruin + SECOND].map((moment, order): ChangeRecord => ({
    address: { galaxy: { level: 10, cell: [273, 448, 247], path: [0] }, body: 'AC2', thing: 'region/2/settlement/7/bldg/p0-0' },
    order, since: String(moment), op: 'set', value: true,
    field: '@buildings.' + ['started', 'opened', 'repaired', 'rebuilt', 'reopened'][order]!,
  }));
  const buildingAt = (moment: bigint) => {
    const service = serviceAt(built, abandoned, moment, changes);
    if (!service.ok) throw new Error(service.error.kind);
    const made = makeHouse({ ...fixture, plot, body, gravityMS2: 9.8, wet: 0.7, ...service.value, moment }, stuff);
    if (!made.ok) throw new Error(made.error.kind);
    return made.value.building;
  };
  const finished = buildingAt(built + SECOND), repairing = buildingAt(best);
  const foundation = buildingAt(built), left = buildingAt(ruin - SECOND), rebuilding = buildingAt(ruin);
  expect(foundation).toMatchObject({ stage: 'building', rooms: [], doors: [], solids: [{ what: 'ground floor' }] });
  expect(finished.rooms.length).toBeGreaterThan(0);
  expect(repairing).toMatchObject({ stage: 'repair', maintained: String(best), rooms: finished.rooms });
  expect(left).toMatchObject({ stage: 'ruin', rooms: [], repairShare: 0 });
  expect(rebuilding).toMatchObject({ stage: 'rebuilding', built: String(ruin), abandoned: null, rooms: [] });
  expect(buildingAt(ruin + SECOND)).toMatchObject({ stage: 'use', seed: finished.seed, rooms: finished.rooms });
  const spot = { direction: [0, 0, 1] as [number, number, number], cellM: 0.2 };
  const count = (building: typeof foundation) => {
    const mesh = building.at(spot);
    if (!mesh.ok) throw new Error(mesh.error.kind);
    return mesh.value.meshes.reduce((sum, part) => sum + part.triangles, 0);
  };
  expect(count(foundation)).toBeLessThan(count(finished));
  expect(count(rebuilding)).toBe(count(foundation));
});

it('gives world contact the same open doorway and raised floor as the plot mesh', () => {
  const radiusM = 6_371_000, centreDir = [0, 0, 1] as [number, number, number];
  const made = makeHouse({ ...fixture, plot, body, gravityMS2: 9.8, wet: 0.7, built, moment: best,
    site: { radiusM, centreDir } }, stuff);
  if (!made.ok) throw new Error(made.error.kind);
  const placed = contactFor(made.value.building);
  if (!placed.ok) throw new Error(placed.error.kind);
  const contact = placed.value.at({ direction: centreDir, cellM: 0.08 });
  if (!contact.ok) throw new Error(contact.error.kind);
  const space = new Space({ relief: { radiusM, most: 25, least: 25, cellM: 1, block: 4,
    top: () => 25, heights: (_face, _level, _x, _y, n) => new Float64Array((n + 1) ** 2).fill(25) } });
  space.puts = contact.value.flatMap(item => [...placedShapes(item, sorted(item.mesh))]);
  const [door] = placed.value.doors;
  const headM = add(door!.atM, unit(door!.atM), 0.3);
  const capsule = { r: 0.2, tall: 1.3, up: unit(door!.atM) };
  expect(Math.hypot(...door!.atM)).toBeCloseTo(radiusM + 25 + made.value.building.doors[0]!.atM[2], 5);
  expect(space.sweep(add(headM, [-1, 0, 0]), [3, 0, 0], capsule)).toBeUndefined();
  expect(space.sweep(add(headM, [-1, -door!.widthM, 0]), [3, 0, 0], capsule)?.what).toBe(made.value.building.wallStuff);
});

it('fits a stone entrance flight to the ground outside a raised house', () => {
  const garden = { ...plot, ring: [[0, -3], [12, -3], [12, 10], [0, 10]] as const };
  const causes = { ...fixture, plot: garden, body, gravityMS2: 9.8, wet: 0.7, built, moment: best };
  const answer = makeHouse({ ...causes, ground: {
    frame: { originM: [0, 0, 25], along: [1, 0] }, widthM: 12, depthM: 10, undersideM: 0,
    heightAt: (_eastM, northM) => succeeded(northM < 0 ? 24.55 : 25),
  } }, stuff);
  if (!answer.ok) throw new Error(answer.error.kind);
  const { building } = answer.value;
  const steps = building.solids.filter(part => part.what === 'entrance steps');
  expect(steps).toHaveLength(2);
  expect(passagesOf(building)[0]).toHaveLength(5);
  const full = building.at({ direction: [0, 0, 1], cellM: 0.2 });
  const without = makeHouse(causes, stuff);
  if (!without.ok || !full.ok) throw new Error('The house did not open');
  const plain = without.value.building.at({ direction: [0, 0, 1], cellM: 0.2 });
  if (!plain.ok) throw new Error(plain.error.kind);
  const count = (mesh: typeof full.value) => mesh.meshes.reduce((sum, part) => sum + part.triangles, 0);
  expect(count(full.value)).toBeGreaterThan(count(plain.value));
});

it('fits the existing workshop design on a work plot', () => {
  const made = makeHouse({ ...fixture, plot: { ...plot, use: 'work-smith' }, body,
    gravityMS2: 9.8, wet: 0.7, built, moment: best }, stuff);
  expect(made).toMatchObject({ ok: true, value: { building: {
    design: 'five-foot', rooms: [{ use: 'workshop' }, { use: 'workshop' }], doors: [{ id: 'front' }],
  } } });
});
