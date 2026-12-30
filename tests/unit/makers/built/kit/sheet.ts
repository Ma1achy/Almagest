import { expect } from 'vitest';
import { explainFit } from '../../../../../src/makers/built/kit/build';
import type { Body } from '../../../../../src/makers/built/kit/float';
import type { Fitting } from '../../../../../src/makers/built/kit/parts';
import { runDrive } from '../../../../../src/makers/built/kit/power';
import { makePlan, plans } from '../../../../../src/makers/built/kit/plans';
import { listAllSpaceBases } from '../../../../../src/makers/built/space-works/design/bases';
import { workFittings } from '../../../../../src/makers/built/space-works/design/fittings';
import { auditSpaceBase } from '../../../../../src/makers/built/space-works/design/synthesize';
import { BOATS } from '../../../../../src/makers/built/towns/buildings/boat/boats';
import { berthOf } from '../../../../../src/makers/built/towns/buildings/boat/berth';
import type { VehicleReading } from '../../../../../src/makers/built/vehicles/record';

const bath = { densityKgM3: 1025, gravityMS2: 9.81 };
const hull: Body = { stations: [-5, 5].map(x => ({ x, p: [[-2, 0], [2, 0], [2, 1], [-2, 1]] })) };
const at = { built: 0n, moment: 0n, body: { occupiedWidthM: 0.7, occupiedHeightM: 1.7 } };

function workshop(frameKg: number, motor: Fitting) {
  const stock = new Map<string, Fitting>();
  function fit(id: string, role: Fitting['role'], massKg: number, detail: Partial<Fitting> = {}) {
    stock.set(id, { id, role, count: 1, massKg, centreM: [0, 0, 0.3], needs: {}, gives: {}, ...detail });
  }
  fit('frame', 'frame', frameKg, { gives: { mount: 8 } });
  fit('wheel', 'support', 12, { support: 'wheel', count: 4, foundation: {
    kind: 'ground', gravityMS2: 9.81, sectionM2: 0.2, limitPa: 2e5 } });
  fit('ground', 'support', 120, { foundation: { kind: 'ground', sectionM2: 4, limitPa: 3e5, gravityMS2: 9.81 } });
  fit('deck', 'deck', 140, { needs: { mount: 1 } });
  const configured = runDrive(motor.motor!, 200, 20);
  if (!configured.ok) throw new Error(configured.error.kind);
  stock.set('drive', { ...motor, ...configured.value.drive, centreM: [0, 0, 0.3] });
  fit('joint', 'joint', 5, { needs: { shaftW: 200 }, joints: [{ toPartId: 'frame', loadN: 400, capacityN: 800 }] });
  fit('control', 'control', 1);
  fit('radiator', 'radiator', 8, { gives: { heatW: 500 } });
  fit('floor', 'floor', 150, { needs: { mount: 1 } });
  fit('tool', 'tool', 25);
  fit('shell', 'shell', 220, { needs: { mount: 2 } });
  fit('opening', 'opening', 4, { clearance: { widthM: 1, heightM: 2 }, gives: { passage: 1 } });
  fit('place', 'place', 70, { clearance: { widthM: 1, heightM: 2 }, gives: { places: 1 } });
  fit('hull', 'hull', 300, { foundation: { kind: 'hull', hull, bath, depthM: 10 } });
  fit('store', 'store', 150, { gives: { energyJ: 4e6 } });
  fit('lamp', 'lamp', 2, { needs: { powerW: 20 } });
  fit('orbit', 'support', 0, { foundation: { kind: 'orbit', radiusM: 7e6, hostMassKg: 6e24 } });
  fit('lock', 'lock', 5, { thermalisedW: 50, needs: { powerW: 50, heatW: 50 } });
  fit('collector', 'collector', 22, { gives: { powerW: 50 } });
  fit('envelope', 'support', 0, { foundation: {
    kind: 'envelope', maxSpanM: 80, site: { gravityMS2: 5, air: { densityKgM3: 3, pressurePa: 2e5, windAlongMps: 0, breathable: true } },
    envelope: { kind: 'envelope', maxRadiusM: 40, skinKgM2: 0.2, filling: { kind: 'light-gas', densityKgM3: 0.3 } },
  } });
  return stock;
}

const list = (parts: readonly Fitting[]) => parts.map(part => part.id + '×' + part.count).join(', ');

export function kitSheet(vehicles: readonly VehicleReading[]) {
  const rows: (string | number | undefined)[][] = [];
  const engine = vehicles[0]!.fittings!.find(part => part.motor)!;
  expect(engine.source).toBe('engine');
  const stock = workshop(90, engine), changed = workshop(120, engine);
  const original = new Map(stock).set('drive', { ...engine, centreM: [0, 0, 0.3] });
  expect(makePlan(plans[3], original, at)).toMatchObject({ error: { kind: 'short-slot', slot: 'powerW', available: 6, needed: 20 } });
  expect(makePlan(plans[1], original, at)).toMatchObject({ value: { workW: 200 } });
  for (const plan of plans) {
    const first = makePlan(plan, stock, at), second = makePlan(plan, changed, at);
    if (!first.ok) throw new Error(explainFit(first.error));
    if (!second.ok) throw new Error(explainFit(second.error));
    const result = first.value;
    expect(second.value.massKg).toBeGreaterThan(result.massKg);
    if (result.parts.some(part => part.motor)) {
      expect(result.parts.find(part => part.motor)!.motor).toBe(engine.motor);
      expect(result.inputW).toBeCloseTo(result.workW / engine.motor!.efficiency + result.lampInputW);
    }
    const support = Array.from(result.held.values())[0]!;
    rows.push([result.parts.some(part => part.motor) ? 'Fixture with drive from ' + vehicles[0]!.address : 'Fixture', plan.name, list(result.parts), result.massKg, second.value.massKg,
      result.inputW, result.workW, result.heatW, support.draughtM, support.liftN, support.pressurePa, support.periodS]);
  }
  for (const v of vehicles) {
    expect(v.fittings).toBeDefined();
    rows.push([v.address, [v.medium, v.support.kind, v.drive].join(' '), list(v.fittings!), v.massKg, undefined,
      v.inputW, v.workW, v.heatW, v.draughtM, v.liftN, v.contactPa]);
  }
  for (const [name, make] of Object.entries(BOATS)) {
    const boat = make(101);
    const berth = berthOf(boat.body, boat.fittings(), { surfacePresent: true, liquid: 'water', column: bath,
      depthM: 100, iceCoverShare: 0 }, bath.gravityMS2, vehicles[0]!.address);
    if (!berth.ok) throw new Error(name + ' ' + JSON.stringify(berth.error));
    expect(berth.value.loadedKg).toBe(boat.pose.mass);
    rows.push(['Boat seed 101', name, list(berth.value.parts), boat.pose.mass, undefined,
      undefined, undefined, undefined, berth.value.draughtM]);
  }
  const groups = new Map<string, number>();
  for (const base of listAllSpaceBases()) {
    const group = base.sourceGroup;
    const count = groups.get(group) ?? 0;
    if (count >= 2 || base.provisions.support !== 'orbit' || base.provisions.checkHands) continue;
    const { result } = auditSpaceBase(base, false);
    if (!result.ok) continue;
    const work = result.value;
    const fitted = workFittings(work.parts, work.foundedMoment);
    if (!fitted.ok) throw new Error(fitted.error.reason);
    groups.set(group, count + 1);
    rows.push(['Audit ' + group, base.id, list(fitted.value.parts), fitted.value.massKg, undefined,
      work.powerConsumedW, undefined, work.heatOutW, undefined, undefined, undefined, work.placement.periodS]);
    if (rows.length === 30) break;
  }
  expect(rows).toHaveLength(30);
  if (process.env.ALMAGEST_KIT_PROOF === '1') {
    const header = ['Source', 'Design', 'Parts', 'Mass kg', 'Frame +30 kg: mass kg', 'Input or station load W',
      'Shaft W', 'Heat out W', 'Draught m', 'Lift N', 'Contact Pa', 'Period s'];
    for (const row of [header, ...rows]) console.log('KIT_SHEET ' + header.map((_, i) => row[i] ?? '').join('\t'));
  }
}
