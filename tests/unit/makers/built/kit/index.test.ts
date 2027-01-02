import { expect, it } from 'vitest';
import { rest, draughtOf, type Body } from '../../../../../src/makers/built/kit/float';
import { ageVehicle } from '../../../../../src/makers/built/kit/life';
import { evaluateLifecycleAt } from '../../../../../src/makers/built/kit/maintenance';
import { fate } from '../../../../../src/makers/built/kit/weathering';
import * as boat from '../../../../../src/makers/built/towns/buildings/boat/float';
import * as networks from '../../../../../src/makers/built/networks/age';
import * as house from '../../../../../src/makers/built/towns/architecture/buildings/house/age';
import * as vehicles from '../../../../../src/makers/built/vehicles/life';

it('keeps a single loaded hull and maintenance implementation behind existing entry points', () => {
  expect(boat.rest).toBe(rest);
  expect(vehicles.ageVehicle).toBe(ageVehicle);
  expect(networks.evaluateLifecycleAt).toBe(evaluateLifecycleAt);
  expect(house.fate).toBe(fate);
  const hull: Body = { stations: [-1, 1].map(x => ({ x, p: [[-1, 0], [1, 0], [1, 1], [-1, 1]] })) };
  const pose = rest(hull, [{ m: 400, name: 'house', at: [0, 0, 0.5] }], 0, { densityKgM3: 500, gravityMS2: 2 });
  expect(draughtOf(hull, pose)).toBeCloseTo(0.2);
});

import { jetPowerW, powerBalance } from '../../../../../src/makers/built/kit/power';
import { jointRating, shellStressPa } from '../../../../../src/makers/built/kit/strain';

it('rates drive and shell fittings by their loads', () => {
  const workW = jetPowerW(5, 20);
  expect(powerBalance(workW, { efficiency: 0.5, servicesW: 5 }, 105, 55))
    .toEqual({ ok: true, value: { inputW: 105, workW: 50, heatW: 55 } });
  expect(powerBalance(workW, { inputW: 49 }, 105, 55).ok).toBe(false);
  expect(powerBalance(workW, { inputW: 105 }, 105, 54).ok).toBe(false);
  expect(shellStressPa(10, 3, true, 0.5)).toBe(30);
  expect(jointRating(10, 20, 2)).toEqual({ loadN: 10, capacityN: 40 });
});

import { build } from '../../../../../src/makers/built/kit/build';
import type { Fitting } from '../../../../../src/makers/built/kit/parts';
import { runDrive } from '../../../../../src/makers/built/kit/power';
import { steps } from '../../../../../src/universe/time/clock';

const at = { built: 10n, moment: 10n + steps(0.5), stocks: new Set(['steel']), habits: new Set(['riveted']),
  body: { occupiedWidthM: 0.8, occupiedHeightM: 1.9 } };
const frame: Fitting = { id: 'web', role: 'frame', count: 1, materialId: 'steel', habits: ['riveted'], since: 10n,
  stress: { workingPa: 1000, limitPa: 2000, modulusPa: 1e6 }, needs: {}, gives: { mount: 2 } };

it('fits one drive to multiple loads, counts each connection and refuses missing supply', () => {
  const source = runDrive({ kind: 'engine', inputLimitW: 100, maxHeatW: 60, efficiency: 0.5 }, 40, 10);
  if (!source.ok) throw new Error(source.error.kind);
  const loads: Fitting[] = [frame, source.value.drive,
    { id: 'cooler', role: 'radiator', count: 1, needs: { mount: 1 }, gives: { heatW: 50 } },
    { id: 'grind', role: 'tool', count: 1, needs: { mount: 1, shaftW: 40 }, gives: {},
      joints: [{ toPartId: 'web', loadN: 50, capacityN: 50 }],
      sound: [{ sound: 'click', frequencyHz: 40, periodS: 2, loudness: 1, durationS: 0.5 }] },
    { id: 'light', role: 'lamp', count: 1, needs: { powerW: 10 }, gives: {} }];
  const made = build(loads, at);
  expect(made).toMatchObject({ ok: true, value: { workW: 40, inputW: 90, heatW: 50, lampInputW: 10, sound: [{ cycleShare: 0.25 }] } });
  expect(made.ok && made.value.strain.get('web')).toBe(0.001);
  expect(build(loads.slice(1), at)).toMatchObject({ error: { kind: 'missing-fitting' } });
  expect(build([...loads, { ...loads[2]!, id: 'more' }], at)).toMatchObject({ error: { kind: 'short-slot', slot: 'mount' } });
  for (const part of [{ since: 11n }, { habits: ['grown'] }, { materialId: 'clay' }])
    expect(build([{ ...frame, ...part }], at)).toMatchObject({ error: { kind: 'unavailable-fitting' } });
  expect(build([{ ...frame, clearance: { widthM: 0.5, heightM: 2 } }], at).ok).toBe(false);
});

import { durability, trafficWear, unkept } from '../../../../../src/makers/built/kit/exposure';

it('uses the same traffic contribution for a trail and its own share, and half lives for leaks', () => {
  expect(trafficWear(20, 0)).toBe(1);
  const scales = durability(1, 1361);
  expect(unkept(scales.sealHalfLifeYears, scales).pressureShare).toBeCloseTo(0.5);
  expect(unkept(scales.spinHalfLifeYears, scales).spinShare).toBeCloseTo(0.5);
  expect(durability(1, 4 * 1361).breakupOnsetYears).toBe(scales.breakupOnsetYears / 2);
});

import { makePlan, plans } from '../../../../../src/makers/built/kit/plans';
import { solidAt, type Shape } from '../../../../../src/makers/built/craft/shapes';
import { HERE } from '../../../../../src/makers/built/craft/solid';
import { STUFF_INDEX } from '../../../../../src/makers/built/craft/stuff';

it('sizes a floating floor, rejects unsupported loads and keeps real fittings at different cell sizes', () => {
  const floor: Fitting<readonly Shape[]> = { ...frame, role: 'floor', massKg: 100, centreM: [0, 0, 0.1],
    shape: [{ frame: HERE, form: 'tank', radiusM: 1, lengthM: 2, stuff: STUFF_INDEX.steel }] };
  const support: Fitting<readonly Shape[]> = { id: 'supports', role: 'support', count: 1, needs: {}, gives: {},
    foundation: { kind: 'ground', sectionM2: 1, limitPa: 999, gravityMS2: 10 } };
  expect(build([floor, support], at)).toMatchObject({ error: { kind: 'refused-support', law: 'bearing' } });
  const fitted = build([floor], at);
  if (!fitted.ok) throw new Error(fitted.error.kind);
  const coarse = solidAt(fitted.value, 0.2), fine = solidAt(fitted.value, 0.01);
  expect(coarse.ok && coarse.value.index.length).toBeGreaterThan(0);
  expect(fine.ok && fine.value.index.length).toBeGreaterThanOrEqual(coarse.ok ? coarse.value.index.length : Infinity);
  const stock = new Map([['floor', floor]]);
  expect(makePlan(plans[5], stock, at)).toMatchObject({ error: { kind: 'missing-fitting', target: 'envelope' } });
  const floating = build([floor, { ...support, foundation: {
    kind: 'envelope', maxSpanM: 20, site: { gravityMS2: 8, air: { densityKgM3: 2, pressurePa: 1e5, breathable: true, windAlongMps: 0 } },
    envelope: { kind: 'envelope', filling: { kind: 'light-gas', densityKgM3: 0.2 }, skinKgM2: 0.1, maxRadiusM: 10 },
  } }], at);
  expect(floating.ok && floating.value.held.get('supports')!.liftN).toBeCloseTo(floating.ok ? floating.value.massKg * 8 : Infinity);
});

import vehicle from '../../../../../src/makers/built/vehicles/plug';
import { NONE } from '../../../../../src/universe/common';

it('lists the actual plan records on the bare card without a page or a workshop', async () => {
  const response = await vehicle.verbs[0]!.answer({ args: ['plans'], flags: {}, address: null, seed: 101,
    moment: 0n, how: NONE, take: async () => { throw new Error('unexpected face'); } });
  expect(response).toEqual({ ok: true, value: plans });
  const wrong = makePlan({ name: 'Bad fit', parts: ['drive'] }, new Map([['drive', frame]]), at);
  expect(wrong).toMatchObject({ ok: false, error: { kind: 'invalid-fitting' } });
});

it('requires an independent supply, accounts for direct losses and isolates a worn or abandoned fitting', () => {
  const lamp: Fitting = { id: 'left lamp', role: 'lamp', count: 1, needs: { powerW: 10 }, gives: {},
    sound: [{ sound: 'buzz', frequencyHz: 60, periodS: 1, loudness: 1, durationS: 1 }] };
  expect(build([{ ...lamp, gives: { powerW: 10 } }], at)).toMatchObject({ error: { kind: 'invalid-fitting' } });
  const generator: Fitting = { id: 'generator', role: 'drive', count: 1, gives: { powerW: 10 }, needs: {}, rejectedW: 5 };
  expect(build([generator, lamp], at)).toMatchObject({ value: { inputW: 15, heatW: 5, workW: 10 } });
  const material = { id: 'copper', lossMPerS: 0.01, thicknessM: 0.01, densityKgM3: 9000, allowableStressPa: 1000 };
  const history = { built: at.built, minimumThicknessM: 0.006, events: [],
    exposure: [{ from: at.built, until: at.moment, materialLossMultiplier: 1, wearMPerS: 0, growthCoverPerS: 0 }] };
  const service = { material, history };
  const worn = build([{ ...lamp, service }], at);
  expect(worn).toMatchObject({ value: { lampInputW: 0, sound: [], parts: [{ id: lamp.id }] } });
  expect(worn.ok && worn.value.service.get(lamp.id)?.state).toBe('worn');
  expect(ageVehicle({ ...material, lossMPerS: -1 }, history, at.moment).ok).toBe(false);
  const mended = { material, history: { ...history, events: [{ kind: 'mended' as const, moment: at.moment, restoredM: 0.005 }] } };
  expect(build([generator, { ...lamp, service: mended }], at)).toMatchObject({ value: { lampInputW: 10, sound: [{ sound: 'buzz' }] } });
  const salvage = { material, history: { ...history, events: [{ kind: 'abandoned' as const, moment: at.built }] } };
  expect(build([{ ...generator, service: salvage }, lamp], at)).toMatchObject({ error: { kind: 'short-slot', slot: 'powerW' } });
});

import { launch, type World } from '../../../../../src/makers/built/towns/buildings/boat/afloat';
import { Scene } from '../../../../../src/makers/built/towns/ground/kit';
import { build as machineParts, things } from '../../../../../src/makers/life/alien/machines/thing';

it('rebuilds the hull when its ribs or the cell size change at the same address', () => {
  const scene = new Scene();
  const world: World = { sea: boat.still, wind: [1, 0], tide: [0, 0], t: 0, eye: [0, 3, 5], pxAt: 0.1 };
  const placed = { kind: 'rowing', seed: 101, x: 0, y: 0, yaw: 0 };
  launch(scene, world, placed);
  const count = scene.mesh.length;
  launch(scene, world, placed);
  expect(scene.mesh.length).toBe(count);
  const damaged = { ...placed, ribsLost: 1 };
  launch(scene, world, damaged);
  expect(scene.mesh.length).toBe(count + 1);
  launch(scene, { ...world, pxAt: 0.01 }, damaged);
  expect(scene.mesh.length).toBe(count + 2);
});

it('rebuilds a changed machine shape even with the same name, seed and dimensions', () => {
  const base = things()[0]!;
  const p = { size: [1, 1, 1], out: [[0, 0], [1, 0], [0, 1]] };
  const sample = (kind: string) => machineParts({ ...base, parts: { sample: { kind, stuff: 'bone', p } } },
    { only: ['sample'], fine: 0.4 })[0]!.mesh;
  const solid = sample('lump');
  expect(sample('slab').nt).not.toBe(solid.nt);
  expect(sample('lump').nt).toBe(solid.nt);
});

it('charges traction and hovering to the shaft after weighing the complete assembly', () => {
  const support: Fitting = { id: 'feet', role: 'support', massKg: 5, count: 1, needs: {}, gives: {} };
  const cart: Fitting = { ...support, foundation: { kind: 'contact', medium: 'rail', speedMps: 4,
    site: { gravityMS2: 10, ground: { bearingPa: 10000, rail: true, gradeTan: 0, traction: 1 } },
    contacts: { kind: 'wheel', count: 4, contactM2: 0.01, radiusM: 0.5, drivenShare: 1, rollingResistance: 0.1 } } };
  const motor: Fitting = { id: 'motor', role: 'drive', massKg: 5, count: 1, needs: {}, gives: { shaftW: 40 } };
  expect(build([cart, motor], at)).toMatchObject({ value: { workW: 40 } });
  expect(build([cart, motor, { ...frame, massKg: 1 }], at)).toMatchObject({ error: { kind: 'short-slot', slot: 'shaftW' } });
  const rotor: Fitting = { ...support, foundation: { kind: 'flight', speedMps: 0,
    site: { gravityMS2: 10, air: { densityKgM3: 2, windAlongMps: 0, pressurePa: 1e5, breathable: true } },
    surface: { kind: 'rotor', areaM2: 1, figureOfMerit: 1 } } };
  expect(build([rotor, motor], at)).toMatchObject({ error: { kind: 'short-slot', slot: 'shaftW', needed: 500 } });
  expect(build([{ ...motor, gives: { shaftW: 500 } }, rotor], at)).toMatchObject({ value: { workW: 500 } });
});

import { choosePlan } from '../../../../../src/makers/built/kit/plans';

it('chooses a workshop by date, available material, local practice, clearance and cost in either order', () => {
  const plan = { name: 'Salvage', parts: ['frame', 'opening'] } as const;
  const offer = (id: string, massKg: number, overrides: Partial<Fitting> = {}, widthM = 1, since = 0n) => ({
    id, since, stock: new Map<string, Fitting>([
      ['frame', { ...frame, massKg, ...overrides }],
      ['opening', { id: 'gate', role: 'opening', count: 1, needs: { mount: 1 }, gives: {}, clearance: { widthM, heightM: 2 } }],
    ]),
  });
  const offers = [offer('later', 1, {}, 1, at.built + 1n), offer('heavy', 50), offer('light', 30),
    offer('low', 10, {}, 0.6), offer('grown', 12, { habits: ['grown'] }), offer('rare', 2, { materialId: 'missing' })];
  const selected = choosePlan(plan, offers, at);
  expect(selected).toMatchObject({ ok: true, value: { offer: 'light', assembly: { massKg: 30 },
    rejected: [{ offer: 'grown' }, { offer: 'low' }, { offer: 'rare' }] } });
  expect(choosePlan(plan, offers.reverse(), at)).toEqual(selected);
  expect(choosePlan(plan, [], at)).toEqual({ ok: false, error: { kind: 'no-workshop' } });
});

import { emitterGives, shipEmitter } from '../../../../../src/makers/shared/light/adapters/emit';
import { FULL_SPECTRUM_BAND, TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';

it('passes the installed lamp spectrum into the ship reading without counting it again as heat', () => {
  const source: Fitting = { id: 'power', role: 'collector', count: 1, needs: {}, gives: { powerW: 10 } };
  const lamp: Fitting = { id: 'light', role: 'lamp', count: 1, needs: { powerW: 10 }, gives: {}, rejectedW: 6,
    thermalisedW: 6, lines: [{ name: 'beam', nuCenterHz: 5e14, sigmaHz: 1e8, totalWatts: 4,
      beam: { axis: [0, 1, 0], halfAngleRad: 0.2 } }] };
  const fitted = build([lamp, source], at);
  if (!fitted.ok) throw new Error(fitted.error.kind);
  expect(fitted.value).toMatchObject({ inputW: 10, workW: 4, heatW: 6 });
  const record = { kind: 'ships' as const, address: '10/273/448/247/0>8/12/3/0/17>A1', hullAreaM2: 0,
    hullMaterial: 'carbon' as const, hullTemperatureK: 0, reactorPowerW: 0, radiatorTemperatureK: 0, lines: fitted.value.lines };
  expect(emitterGives(shipEmitter(record), at.moment, FULL_SPECTRUM_BAND)).toMatchObject({ value: { totalWatts: 4,
    parts: [{ name: 'beam', direction: 'beamed', axis: [0, 1, 0] }] } });
  const gamma = TWELVE_BANDS.find(band => band.id === 'gamma')!;
  expect(emitterGives(shipEmitter(record), at.moment, gamma)).toMatchObject({ value: { totalWatts: 0 } });
  expect(build([{ ...lamp, rejectedW: 10, thermalisedW: 10 }, source], at).ok).toBe(false);
});

it('charges a transferred engine for the work of its new shaft, even at partial load', () => {
  const engine = runDrive({ kind: 'engine', inputLimitW: 1000, maxHeatW: 600, efficiency: 0.5 }, 400, 40);
  if (!engine.ok) throw new Error(engine.error.kind);
  const mill: Fitting = { id: 'stone', role: 'tool', count: 1, needs: { shaftW: 100 }, gives: {} };
  const cold: Fitting = { id: 'cooler', role: 'radiator', count: 1, needs: {}, gives: { heatW: 100 } };
  expect(build([mill, engine.value.drive, cold], at)).toMatchObject({ value: { inputW: 200, heatW: 100, workW: 100 } });
  expect(build([engine.value.drive], at)).toMatchObject({ value: { inputW: 0, workW: 0, heatW: 0 } });
  const other = { ...engine.value.drive, id: 'second engine' };
  expect(build([mill, engine.value.drive, other, cold], at)).toMatchObject({ value: { inputW: 200, heatW: 100 } });
});

import * as panels from '../../../../../src/makers/built/kit/panels';
import * as strain from '../../../../../src/makers/built/kit/strain';
import * as habitat from '../../../../../src/makers/built/space-works/design/laws';

it('uses the same panel and shell ratings for an orbital habitat and workshop parts', () => {
  expect(habitat.solveRadiatorBalance).toBe(panels.solveRadiatorBalance);
  expect(habitat.solvePowerSupply).toBe(panels.solvePowerSupply);
  expect(habitat.solvePressureHullWallM).toBe(strain.solvePressureHullWallM);
  const sink = panels.solveRadiatorBalance(100, 300, 3);
  expect(sink.ok && sink.value.heatOutW).toBeCloseTo(100);
});

import { momentAfterYears } from '../../../../../src/makers/built/space-works/units';
import { remnants } from '../../../../../src/makers/built/kit/exposure';

it('leaks by time since abandonment and keeps only surviving structure for reuse', () => {
  const shell = { ...frame, role: 'shell' as const, massKg: 50, service: {
    material: { id: 'steel', densityKgM3: 7800, thicknessM: 0.05, allowableStressPa: 1e8, lossMPerS: 0 },
    history: { built: 0n, minimumThicknessM: 0.01, events: [{ kind: 'abandoned' as const, moment: momentAfterYears(0n, 2) }],
      exposure: [{ from: 0n, until: momentAfterYears(0n, 20), materialLossMultiplier: 1, wearMPerS: 0, growthCoverPerS: 0 }],
      seal: { pressurePa: 100000, halfLifeYears: 5 } },
  } };
  const floor: Fitting = { id: 'reclaimed floor', role: 'floor', count: 1, needs: { mount: 2 }, gives: {} };
  const old = remnants<Fitting>([shell, floor], 0.5, part => part.role === 'shell');
  const home = build([...old, floor], { ...at, built: momentAfterYears(0n, 3), moment: momentAfterYears(0n, 7) });
  expect(home.ok && home.value.service.get(shell.id)).toMatchObject({ state: 'abandoned', pressurePa: 50000 });
  expect(remnants([floor], 0.5, part => part.role === 'shell')).toEqual([]);
});

it('uses every fitted mass and the operator reach when checking a hand support', () => {
  const mount: Fitting = { id: 'grip', count: 1, needs: {}, gives: {}, role: 'support',
    foundation: { kind: 'held', reachM: 0.5, diameterM: 0.8, grip: { hands: 2, forceN: 50, gravityMS2: 10 } } };
  expect(build([mount, { ...frame, massKg: 10 }], at).ok).toBe(true);
  expect(build([mount, { ...frame, massKg: 11 }], at)).toMatchObject({ error: { kind: 'refused-support', law: 'hand load' } });
  const short = { kind: 'held' as const, reachM: 0.3, diameterM: 0.8, grip: { hands: 2, forceN: 50, gravityMS2: 10 } };
  expect(build([{ ...mount, foundation: short }, { ...frame, massKg: 1 }], at).ok).toBe(false);
});
