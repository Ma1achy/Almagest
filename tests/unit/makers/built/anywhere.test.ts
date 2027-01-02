import { expect, it } from 'vitest';
import type { Carrier, Colony, HabitatBase, Surroundings } from '../../../../src/makers/built/anywhere/design';
import { survey } from '../../../../src/makers/built/anywhere/survey';
import { YEAR_S } from '../../../../src/universe/time/clock';
import { placeKey } from '../../../../src/universe/address/place-key';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1', thing: 'trial' });
const colony: Colony = {
  address, seed: 3, began: 0n, joins: [], repairs: [], airPa: 100000, warmthK: 295,
  spinMS2: 9, roomM2: 40, personKg: 70, demandW: 2000, availableW: 1e12, availableKg: 1e16,
};
const sea = { depthM: 150, bottomM: 150, densityKgM3: 1025, waveM: 1, iceM: 0, nearVent: false };
const orbit = { hostMassKg: 6e24, axisM: 9e6, clearM: 7e6, outerM: 2e8, lifetimeS: 1e4 * YEAR_S, dayS: 86400 };
const outside: Surroundings = {
  gravityMS2: 9, pressurePa: 100000, temperatureK: 320, radiusM: 6e6, direction: [1, 0, 0],
  velocityMS: [0, 0, 0], lightWm2: 300, heatWm2: 0.1, heightM: 0, gasKgMol: 0.044,
  ground: { gradeTan: 0, bearingPa: 1e8, traction: 0.5, rail: false }, sea, orbit,
};
const base: HabitatBase = {
  id: 'trial', name: 'Trial', reason: 'Load test', site: 'land', source: 'grid', collector: 'glass',
  arrangement: 'street', range: [1, 1], serviceYears: 100,
  deck: { shape: 'dome', lengthM: 80, widthM: 40, heightM: 6, copies: 1 },
  carrier: { kind: 'ground', sectionM2: 8 }, skin: { stuff: 'aluminium', wallM: 0.02, bayM: 4 },
};
const lift: Carrier = { kind: 'lift', filling: 'breath', reachM: 300, skinKgM2: 0.2 };
const float: Carrier = { kind: 'float', keelM: 4, centreM: 2, drift: true };
const bed: Carrier = { kind: 'bed', anchorM2: 2, vent: false };
const free: Carrier = { kind: 'orbit', lane: 'free', lifts: 0 };
const roof = { spanM: 20, thicknessM: 3, stuff: 'granite' };
const test = (design: Partial<HabitatBase>, site: Partial<Surroundings> = {}, people: Partial<Colony> = {}) =>
  survey({ ...base, ...design }, { ...outside, ...site }, { ...colony, ...people });
const refused = (law: string) => ({ ok: false, error: { kind: 'outside-law', law, says: expect.any(String) } });

it('balances the loaded deck against the actual outside gas and charges heated lift', () => {
  const giant = { gasKgMol: 0.00201588 };
  expect(test({ carrier: lift })).toMatchObject({ ok: true, value: { support: { liftN: expect.any(Number) } } });
  expect(test({ carrier: lift }, giant)).toMatchObject(refused('lift'));
  expect(test({ carrier: { ...lift, filling: 'hydrogen' } }, giant)).toMatchObject(refused('lift'));
  expect(test({ carrier: { ...lift, filling: 'vacuum' } }, giant)).toMatchObject(refused('buckling'));
  const hot = test({ carrier: { ...lift, filling: 'heated' } }, giant);
  expect(hot.ok && hot.value.workW).toBeGreaterThan(0);
  expect(test({ carrier: { ...lift, filling: 'heated' } }, giant, { availableW: 1 })).toMatchObject(refused('power'));
});

it('checks the loaded waterline, both clearances, anchors, depth and external collapse', () => {
  const raft = test({ carrier: float });
  expect(raft.ok && raft.value.support.draughtM).toBeCloseTo((270 + 70 / 40) / 1025);
  expect(test({ carrier: float }, { sea: { ...sea, waveM: 4 } })).toMatchObject(refused('waves'));
  expect(test({ carrier: { ...float, keelM: 0.1 } })).toMatchObject(refused('buoyancy'));
  expect(test({ carrier: bed }, { sea: { ...sea, depthM: 100 } })).toMatchObject(refused('depth'));
  expect(test({ carrier: bed }, { pressurePa: 2e6 }).ok).toBe(true);
  expect(test({ carrier: bed }, { pressurePa: 1e7 })).toMatchObject(refused('pressure'));
  expect(test({ carrier: bed, skin: { ...base.skin, wallM: 0.002 } }, { pressurePa: 3e5 })).toMatchObject(refused('buckling'));
  expect(test({ carrier: { ...bed, anchorM2: 0.01 } })).toMatchObject(refused('anchor'));
  expect(test({ carrier: { ...bed, kind: 'ice' } })).toMatchObject(refused('ice'));
  expect(test({ carrier: { ...bed, vent: true } })).toMatchObject(refused('vent'));
});

it('bounds roof bending, bearing stress, spin, orbital lifetime and synchronism', () => {
  expect(test({ roof }).ok).toBe(true);
  expect(test({ roof: { ...roof, spanM: 100 } })).toMatchObject(refused('roof'));
  expect(test({ carrier: { kind: 'ground', sectionM2: 0.001 } })).toMatchObject(refused('bearing'));
  const deck = { ...base.deck, radiusM: 200 };
  expect(test({ carrier: free, deck }).ok).toBe(true);
  expect(test({ carrier: free, deck: { ...deck, radiusM: 5e4 } })).toMatchObject(refused('spin'));
  for (const bad of [{ axisM: orbit.clearM }, { axisM: orbit.outerM }, { lifetimeS: YEAR_S }])
    expect(test({ carrier: free }, { orbit: { ...orbit, ...bad } })).toMatchObject(refused('orbit'));
  expect(test({ carrier: { ...free, lifts: 1 } })).toMatchObject(refused('synchronism'));
});

it('keeps energy and material accounts and refuses impossible spans and speeds', () => {
  const built = test({});
  expect(built.ok && built.value.heatW).toBe(80 * 2000 + 96000);
  expect(test({}, { temperatureK: 400 })).toMatchObject(refused('heat'));
  expect(test({}, {}, { availableW: 100 })).toMatchObject(refused('power'));
  expect(test({}, {}, { availableKg: 10 })).toMatchObject(refused('stock'));
  expect(test({ deck: { ...base.deck, lengthM: NaN } })).toMatchObject(refused('dimensions'));
  expect(test({ carrier: { kind: 'wheel', speedLimitMS: 1 } }, { dawnMS: 400 })).toMatchObject(refused('dawn'));
  expect(test({ carrier: { kind: 'thrust', accelerationMS2: 1, exhaustMS: 1000 } }, {}, { availableKg: 1e9 })).toMatchObject(refused('propellant'));
});

it('keeps the orbital curvature of a band distinct from the spin of a free rim', () => {
  const deck = { ...base.deck, followsOrbit: true, radiusM: orbit.axisM };
  const narrow = { orbit: { ...orbit, outerM: orbit.axisM + 50 } };
  expect(test({ carrier: free }, narrow).ok).toBe(true);
  expect(test({ carrier: free, deck: { ...base.deck, copies: 3 } }, narrow)).toMatchObject(refused('orbit'));
  const band = test({ deck, carrier: { ...free, lane: 'star' } });
  expect(band).toMatchObject({ ok: true, value: { gravityMS2: 0, spinStressPa: 0, areaM2: Math.PI * 2 * orbit.axisM * deck.widthM } });
  expect(test({ deck: { ...deck, followsOrbit: false }, carrier: free })).toMatchObject(refused('orbit'));
  expect(test({ deck: { ...deck, radiusM: orbit.axisM / 2 }, carrier: free })).toMatchObject(refused('orbit'));
  expect(test({ grown: 'clear ice' })).toMatchObject(refused('melting'));
  expect(test({ source: 'stored' }, {}, { storedJ: 1e6 })).toMatchObject(refused('range'));
  expect(test({ source: 'stored' })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(test({ carrier: float }, { sea: { ...sea, waveM: NaN } })).toMatchObject(refused('waves'));
  expect(test({ carrier: bed }, { sea: { ...sea, bottomM: NaN } })).toMatchObject(refused('depth'));
  expect(test({}, { direction: [0, 0, 0] })).toMatchObject(refused('position'));
});

it('requires the actual light source and distinct ground terminals for a synchronous band', () => {
  for (const illumination of ['cooling', 'accretion'] as const) {
    expect(test({ illumination })).toMatchObject(refused('light'));
    expect(test({ illumination }, { illumination }).ok).toBe(true);
  }
  expect(test({ carrier: free }, { orbit: { ...orbit, dayS: 0 } })).toMatchObject(refused('orbit'));
  const flight = test({ carrier: free });
  if (!flight.ok) throw Error(JSON.stringify(flight.error));
  const dayS = flight.value.support.periodS!;
  const carrier = { ...free, lane: 'synchronous' as const, lifts: 2 };
  const supported = (terminalsRad: number[]) => test({ carrier }, { orbit: { ...orbit, dayS, terminalsRad } });
  expect(supported([])).toMatchObject(refused('terminals'));
  expect(supported([0, 0])).toMatchObject(refused('terminals'));
  expect(supported([0, Math.PI * 2])).toMatchObject(refused('terminals'));
  expect(supported([0, Math.PI]).ok).toBe(true);
});
