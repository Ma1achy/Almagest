import { checkLampPower } from '../../../../../src/makers/shared/light/inspect/lamps';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import shader from '../../../../../src/engine/render/light/lamps/light.wgsl?raw';
import { lampRows } from '../../../../../src/engine/render/light/lamps/rows';
import { assert, expect, it } from 'vitest';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';
import { LIGHT_SPEED_M_S, TWELVE_BANDS, sourcesForPlace, type PlaceSourcesQuery } from '../../../../../src/makers/shared/light';
import { fireEmitter, groundEmitter } from '../../../../../src/makers/shared/light/adapters/emit';
import { phaseCs } from '../../../../../src/core/physics/light/phase.twin';
import { dot } from '../../../../../src/core/math/vec';

const body = { galaxy: '10/14/-56/9/0', star: [8, 12, 3, 0, 17] as const, body: 'A1' };
const ground = { face: 0, level: 9, i: 14, j: 501 };
const address = placeKey({ ...body, ground });
const band = TWELVE_BANDS[5]!;
const harbour = Array.from({ length: 100 }, (_, i) => {
  const id = placeKey({ ...body, ground, thing: 'lantern-' + i });
  return { id, positionAt: [i % 10, Math.floor(i / 10), 2] as const,
    address: fireEmitter({ address: id, fireKind: 'hearth', areaM2: .01, flameTemperatureK: 1800, sootOpticalDepthV: 1 }) };
});
const sample = { pixelRad: .001, normal: [0, 0, 1] as const, toEye: [1, 0, 0] as const, asymmetryG: .6 };
const query = { band, moment: 0n, candidates: harbour, observerPositionM: [0, 0, 0] as const };
function read(q: PlaceSourcesQuery) {
  const result = sourcesForPlace(q);
  assert.isTrue(result.ok);
  return result.value;
}

it('keeps a hundred lanterns within one percent of all paths on a surface and in haze, even looking across the harbour', () => {
  const point = { ...query, observerPositionM: [4, 5, 0] as const };
  const full = read({ ...point, maxStrong: harbour.length });
  const all = full.strong;
  expect(all.length).toBe(100);
  const near = read({ ...point, sample }).lamps!;
  expect(near.beams.length).toBe(8);
  expect(near.beams[0]!.address).toBe(harbour[54]!.id);
  expect(near.rest.count).toBe(92);
  const readings = [near.rest, ...near.beams];
  const result = shade(near);
  expect(result[3]).toBe(100);
  const projected = all.reduce((s, a) => s + a.irradianceWm2 * Math.max(0, dot(sample.normal, a.direction)), 0);
  const air = all.reduce((s, a) => s + a.irradianceWm2 * phaseCs(-dot(sample.toEye, a.direction), sample.asymmetryG), 0);
  expect(Math.abs(readings.reduce((s, a) => s + a.surfaceWm2, 0) / projected - 1)).toBeLessThan(.01);
  expect(Math.abs(readings.reduce((s, a) => s + a.airWm2Sr, 0) / air - 1)).toBeLessThan(.01);
  for (const [i, expected] of [full.totalIrradianceWm2, projected / 4, air / 2].entries())
    expect(Math.abs(result[i]! / expected - 1)).toBeLessThan(.01);
  expect(read({ ...point, sample, candidates: [...harbour].reverse() }).lamps).toEqual(near);
});

it('resolves a town from orbit as one addressed sum and reopens it when the view resolves the streets', () => {
  const orbit = { ...query, observerPositionM: [0, 0, 100000] as const };
  const all = read({ ...orbit, maxStrong: 100 });
  const far = read({ ...orbit, sample }).lamps!;
  expect(far.beams).toHaveLength(1);
  expect(far.beams[0]).toMatchObject({ count: 100, address });
  expect(far.beams[0]!.irradianceWm2 / all.totalIrradianceWm2).toBeCloseTo(1, 10);
  expect(read({ ...orbit, sample: { ...sample, pixelRad: .000001 } }).lamps!.beams).toHaveLength(8);
});

it('carries a pulse along both legs before grouping it and rejects duplicated addresses', () => {
  const distanceM = LIGHT_SPEED_M_S;
  const lamp = { ...harbour[0]!, positionAt: [0, 0, distanceM] as const, dated: { start: steps(-.1), peak: 0n, end: steps(.1) } };
  const reflector = { id: address, address: 'sample:dust', positionAt: [0, 0, 2 * distanceM] as const, crossSectionAreaM2: 12 };
  const at = (s: number) => read({ ...query, candidates: [lamp], reflectors: [reflector], sample, moment: steps(s) });
  expect(at(1).lamps!.beams[0]!.address).toBe(lamp.id);
  expect(at(2).lamps!.beams).toEqual([]);
  expect(at(3).lamps!.beams[0]!.address).toBe(address);
  expect(at(3).strong[0]!.extraEchoDelayS).toBeCloseTo(2);
  expect(sourcesForPlace({ ...query, candidates: [lamp, lamp] })).toMatchObject({ ok: false, error: { kind: 'invalid-address' } });
});

function shade(packet: Parameters<typeof lampRows>[0]) {
  const rows = lampRows(packet);
  assert.isTrue(rows.ok);
  const code = shader + `
@group(0) @binding(0) var<storage, read> rowsIn: LampRows;
@group(0) @binding(1) var<storage, read_write> result: vec4f;
@compute @workgroup_size(1) fn main() {
  let light = lamp_light(rowsIn, 0.25, 0.5);
  result = vec4f(light.irradianceWm2, light.surfaceWm2Sr, light.airWm2Sr, light.count);
}`;
  const result = new Float32Array(4);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: rows.value, 1: result } });
  return result;
}

it('refuses to truncate an overfull packet or upload infinite radiance', () => {
  const packet = read({ ...query, sample }).lamps!;
  expect(lampRows({ ...packet, beams: [...packet.beams, packet.beams[0]!] }).ok).toBe(false);
  expect(lampRows({ ...packet, rest: { ...packet.rest, surfaceWm2: 1e100 } }).ok).toBe(false);
});

it('indexes a reflection by the place of the surface even when orbital mechanics uses a short id', () => {
  const via = { id: 'A1', address: groundEmitter({ address, areaM2: 1, temperatureK: 300, material: 'basalt' }),
    positionAt: [0, 0, 4] as const, crossSectionAreaM2: 1 };
  const reading = read({ ...query, candidates: [harbour[0]!], sample, reflectors: [via] });
  expect(reading.strong.some(beam => beam.viaReflector === via.id)).toBe(true);
  expect(reading.lamps!.beams.map(beam => beam.address)).toContain(address);
});

it('rejects a harbour reading that silently lost the unresolved lanterns', () => {
  const reading = read({ ...query, sample });
  const { beams, rest } = reading.lamps!;
  expect(checkLampPower(reading).ok).toBe(true);
  expect(checkLampPower({ ...reading, lamps: { beams, rest: { ...rest, irradianceWm2: 0 } } }))
    .toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('keeps the visible crescent of a lamp and counts overlapping shadows only once', () => {
  const source = { ...harbour[0]!, radiusM: 1, positionAt: [0, 0, 10] as const };
  const blocker = { id: 'pillar', radiusM: .5, positionM: [.5, 0, 5] as const };
  const behind = { ...blocker, id: 'behind', positionM: [0, 0, 15] as const };
  const look = (occluders: (typeof blocker | typeof behind)[]) =>
    read({ ...query, sample, candidates: [source], occluders }).strong[0]!;
  const crescent = look([blocker]);
  expect(crescent.visibleShare).toBeGreaterThan(.5);
  expect(crescent.visibleShare).toBeLessThan(.75);
  expect(crescent.direction[0]).toBeLessThan(0);
  expect(look([behind])).toMatchObject({ visibleShare: 1 });
  expect(look([blocker, { ...blocker, id: 'post' }]).visibleShare).toBe(crescent.visibleShare);
});
