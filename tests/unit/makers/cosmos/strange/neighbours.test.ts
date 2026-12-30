import { it, expect } from 'vitest';
import { FieldSource } from '../../../../../src/search/field/site';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { written, steps } from '../../../../../src/universe/time/clock';
import { insideInputFromBody, solveInside } from '../../../../../src/makers/cosmos/interiors/face';
import { deriveRecordFromFaces } from '../../../../../src/makers/cosmos/strange/face';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { orbitParts } from '../../../../../src/makers/cosmos/strange/neighbours';
import { surfaceOf } from '../../../../../src/session/star-systems/surface';
import { ringPart } from '../../../../../src/engine/simulate/worlds/system/ring';

it('finds actual hosts, figures, histories and weather in a dated catalogue', () => {
  const seed = 11;
  const sky = new FieldSource(seed);
  const galaxy = catalogueAddress('10/263/248/270/0');
  if (!galaxy.ok) return expect.fail(galaxy.error.kind);
  function read(index: number, id: string) {
    if (!galaxy.ok) return expect.fail(galaxy.error.kind);
    const system = sky.host({ galaxy: galaxy.value, ticks: written(steps(43200)), star: [0, 0, 0, 0, index] }).system()!;
    const body = system.bodies.find(b => b.id === id)!;
    const inside = solveInside(insideInputFromBody(system, body));
    if (!inside.ok) return expect.fail(inside.error.kind);
    const record = deriveRecordFromFaces(seed, { body, system, interior: inside.value });
    const surface = surfaceOf(system, body, inside.value);
    return { body, system, record, surface, ...orbitParts(record) };
  }
  const ordinary = read(24222, 'C3');
  expect(ordinary.companion).toBeNull();
  expect(ordinary.ring).toBeUndefined();
  expect(ordinary.record.stars.length).toBeGreaterThan(1);
  expect(read(24222, 'C4-a').surface.land?.datum?.figure.kind).toBe('tidal-egg');
  expect(read(24222, 'C5').record.story).toBe('drowned');
  const steam = read(24222, 'C1');
  expect(steam.body.air).toBeGreaterThan(400000);
  expect(steam.record.weather).toBe('steam-fog');
  const sulphur = read(24224, 'B4-a');
  expect(sulphur.body.tide).toBeGreaterThan(1.2);
  expect(sulphur.surface.land?.minerals?.bed).toBe('sulphur');
  expect(read(24226, 'A1').record.orbitKind).toBe('dead-star');
  expect(read(24227, 'A4').record.orbitKind).toBe('sideways');
  expect(read(24227, 'A6').surface.land?.datum?.figure.kind).toBe('oblate');
  const moon = read(24232, 'A1-a');
  const host = moon.system.bodies.find(b => b.id === moon.body.about)!;
  expect(moon.companion?.bodyId).toBe(host.id);
  expect(moon.companion?.ring?.depth).toBeGreaterThan(1);
  expect(moon.companion?.ring).toEqual(host.ring);
  expect(ringPart(host).ring?.outer).toBe(moon.companion?.ring?.outer);
  expect(read(24233, 'A1').record.chemistry).toBe('rock-vapour');
  expect(read(24262, 'A1-a').record.orbitKind).toBe('double-planet');
  expect(read(24270, 'A1').record.weather).toBe('glass-squall');
  expect(read(24400, 'AB6-g').record.weather).toBe('methane-haze');
});

it('converts design ring radii in units of the correct body to metres', () => {
  const annuli = STRANGE_WORLDS.flatMap(record => {
    const { ring, companion } = orbitParts(record);
    if (ring) expect(ring.outer).toBe(record.landforms.ringOuterRatio * record.shape.meanRadiusM);
    if (companion?.ring) expect(companion.ring.inner).toBe(companion.radiusM * companion.ringInnerRadius);
    return [ring, companion?.ring].filter(Boolean);
  });
  expect(annuli).toHaveLength(4);
});
