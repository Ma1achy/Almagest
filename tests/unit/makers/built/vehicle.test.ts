import { describe, expect, it } from 'vitest';
import { placeKey } from '../../../../src/universe/address/place-key';
import { makeVehicle, type VehicleCauses } from '../../../../src/makers/built/vehicles/make';
import { vehicleBases } from '../../../../src/makers/built/vehicles/bases';
import { chooseVehicle } from '../../../../src/makers/built/vehicles/choose';
import { ageVehicle, type VehicleHistory } from '../../../../src/makers/built/vehicles/life';
import { steps } from '../../../../src/universe/time/clock';
import { readVehicleHull } from '../../../../src/engine/simulate/ways/hull';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1', thing: 'vehicle trial' });
const causes: VehicleCauses = {
  seed: 42,
  mission: { address, medium: 'ground', distanceM: 800, cruiseMps: 4, cargoKg: 80, cargoM3: 0.3, occupants: 1,
    crew: { massKg: 65, occupiedWidthM: 0.7, occupiedHeightM: 1.2, reachM: 0.6, limbs: 4, breath: 'air' } },
  craft: { material: { id: 'test wood', densityKgM3: 420, thicknessM: 0.01, allowableStressPa: 1e6, lossMPerS: 1e-11 },
    maxLengthM: 9, maxWidthM: 4, maxHeightM: 4, cargoHeightM: 0.6, otherDryMassKg: 5, lampInputW: 5 },
  support: { kind: 'wheel', count: 4, contactM2: 0.06, radiusM: 0.3, drivenShare: 0.5, rollingResistance: 0.01 },
  drive: { kind: 'engine', efficiency: 0.65, maxThrustN: 2e5, inputLimitW: 2e5, energyJ: 2e7, dryKg: 25, storesKg: 15,
    dragAreaM2: 0.5, maxHeatW: 2e4 },
  site: { gravityMS2: 9.81, ground: { gradeTan: 0.05, bearingPa: 50_000, traction: 0.6, rail: false },
    air: { densityKgM3: 1.2, pressurePa: 100_000, windAlongMps: 0, breathable: true } },
};

describe('a carrier follows its load and local laws', () => {
  it('builds repeatably and accounts for its input power', () => {
    const read = makeVehicle(causes, readVehicleHull);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(makeVehicle(causes, readVehicleHull)).toEqual(read);
    expect(read.value.massKg).toBeGreaterThan(185);
    expect(read.value.inputW).toBeCloseTo(read.value.workW + read.value.heatW);
    expect(read.value.parts.map(part => part.kind)).toContain('wheel');
    expect(read.value.contactPa).toBeCloseTo(read.value.massKg * 9.81 / 0.24);
    expect(read.value.maximumGradeTan).toBe(0.05);
    expect(read.value.rangeM).toBeGreaterThan(read.value.distanceM);
  });

  it('refuses unsupported wheels, unbreathable crews and a way with no rail', () => {
    expect(makeVehicle({ ...causes, site: { ...causes.site, ground: { ...causes.site.ground!, bearingPa: 400 } } }, readVehicleHull))
      .toMatchObject({ ok: false, error: { law: 'bearing' } });
    expect(makeVehicle({ ...causes, mission: { ...causes.mission, medium: 'rail' } }, readVehicleHull))
      .toMatchObject({ ok: false, error: { law: 'rail' } });
    expect(makeVehicle({ ...causes, site: { ...causes.site, air: { ...causes.site.air!, breathable: false } } }, readVehicleHull))
      .toMatchObject({ ok: false, error: { law: 'breath' } });
  });

  it('rejects a train on a wall', () => {
    const train: VehicleCauses = { ...causes, mission: { ...causes.mission, medium: 'rail' },
      site: { ...causes.site, ground: { ...causes.site.ground!, gradeTan: 1000, traction: 0.2, rail: true } } };
    expect(makeVehicle(train, readVehicleHull)).toMatchObject({ ok: false, error: { law: 'gradient' } });
  });

  it('uses the loaded draught to refuse a shallow berth', () => {
    const boat: VehicleCauses = { ...causes, mission: { ...causes.mission, medium: 'water', cargoM3: 0.8 },
      support: { kind: 'hull', endWidthShare: 1, freeboardM: 0.10 },
      site: { ...causes.site, water: { liquid: 'water', densityKgM3: 1025, depthM: 3, currentAlongMps: 0, iceCoverShare: 0 } } };
    const afloat = makeVehicle(boat, readVehicleHull);
    expect(afloat, JSON.stringify(afloat)).toMatchObject({ ok: true });
    if (!afloat.ok) return;
    const { lengthM, widthM } = afloat.value.dimensions;
    expect(afloat.value.draughtM).toBeCloseTo(afloat.value.massKg / (lengthM * widthM * 1025));
    const shoal = { ...boat, site: { ...boat.site, water: { ...boat.site.water!, depthM: afloat.value.draughtM! / 2 } } };
    expect(makeVehicle(shoal, readVehicleHull)).toMatchObject({ ok: false, error: { law: 'draught' } });
    expect(makeVehicle({ ...boat, site: causes.site }, readVehicleHull)).toMatchObject({ ok: false, error: { law: 'water' } });
  });

  it('rejects absent wind and air and flies by available muscle in a low pull', () => {
    const wing: VehicleCauses = { ...causes, mission: { ...causes.mission, medium: 'air', cruiseMps: 8 },
      support: { kind: 'wing', areaM2: 30, liftCoefficient: 1, inducedDragFactor: 0.08 },
      drive: { ...causes.drive, kind: 'muscle', inputLimitW: 500, dragAreaM2: 0.04 },
      site: { ...causes.site, gravityMS2: 0.7 } };
    expect(makeVehicle(wing, readVehicleHull)).toMatchObject({ ok: true, value: { drive: 'muscle' } });
    expect(makeVehicle({ ...wing, site: { ...wing.site, gravityMS2: 20 } }, readVehicleHull))
      .toMatchObject({ ok: false, error: { law: 'lift' } });
    expect(makeVehicle({ ...wing, mission: { ...wing.mission, occupants: 0 },
      site: { ...wing.site, air: undefined }, support: { kind: 'envelope', filling: { kind: 'light-gas', densityKgM3: 0.2 }, skinKgM2: 0.1, maxRadiusM: 2 } }, readVehicleHull))
      .toMatchObject({ ok: false, error: { law: 'air' } });
    expect(makeVehicle({ ...wing, drive: { ...wing.drive, kind: 'wind', sailM2: 30 } }, readVehicleHull))
      .toMatchObject({ ok: false, error: { law: 'wind' } });
  });
});

describe('workshop offers and lifetime', () => {
  it('chooses only available craft and uses historical parts as ranges', () => {
    const earlier = { id: 'old works', since: 0n, craft: causes.craft, support: causes.support, drive: causes.drive };
    const later = { ...earlier, id: 'new works', since: steps(100), use: 'freight' as const,
      support: { kind: 'wheel' as const, count: 4, contactM2: 0.06, radiusM: 0.3, drivenShare: 0.5, rollingResistance: 0.01 },
      drive: { ...earlier.drive, kind: 'beast' as const, efficiency: 0.9 } };
    expect(chooseVehicle(causes, steps(10), [later, earlier], readVehicleHull)).toMatchObject({ ok: true, value: { offer: 'old works' } });
    const ready = chooseVehicle(causes, steps(110), [later, earlier], readVehicleHull);
    expect(ready).toMatchObject({ ok: true, value: { offer: 'new works' } });
    expect(chooseVehicle(causes, steps(110), [earlier, later], readVehicleHull)).toEqual(ready);
    expect(vehicleBases).toHaveLength(29);
    expect(vehicleBases.every(base => base.date && base.source && base.parts.length >= 2)).toBe(true);
  });

  it('integrates exposure, repair, wear and overgrowth at the requested clock date', () => {
    const material = { ...causes.craft.material, thicknessM: 1, lossMPerS: 0.05 };
    const history: VehicleHistory = { built: 0n, minimumThicknessM: 0.5, events: [
      { kind: 'mended', moment: steps(8), restoredM: 0.6 },
      { kind: 'abandoned', moment: steps(12) },
      { kind: 'broken-up', moment: steps(24) },
    ], exposure: [
      { from: 0n, until: steps(10), materialLossMultiplier: 1, wearMPerS: 0.05, growthCoverPerS: 0 },
      { from: steps(10), until: steps(30), materialLossMultiplier: 2, wearMPerS: 0, growthCoverPerS: 0.2 },
    ] };
    expect(ageVehicle(material, history, -1n)).toMatchObject({ ok: true, value: { state: 'unbuilt' } });
    expect(ageVehicle(material, history, steps(6))).toMatchObject({ ok: true, value: { state: 'worn' } });
    expect(ageVehicle(material, history, steps(9))).toMatchObject({ ok: true, value: { state: 'mended' } });
    const overgrown = ageVehicle(material, history, steps(14));
    expect(overgrown).toMatchObject({ ok: true, value: { state: 'abandoned', overgrownShare: 0.4 } });
    expect(ageVehicle(material, history, steps(26))).toMatchObject({ ok: true, value: { state: 'broken-up', bearingThicknessM: 0 } });
    expect(ageVehicle(material, { ...history, exposure: history.exposure.slice(0, 1) }, steps(14))).toMatchObject({
      ok: false, error: { kind: 'invalid-vehicle-history' },
    });
    expect(ageVehicle(material, { ...history, events: [{ kind: 'sunk', moment: steps(12) }] }, steps(14)))
      .toMatchObject({ ok: true, value: { state: 'sunk' } });
  });
});
