import { assert, expect, it } from 'vitest';
import { failed } from '../../../../../src/core/result';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugFaults, verbNamed } from '../../../../../src/session/plug/register';
import type { Plug } from '../../../../../src/session/plug/contract';
import { stateAt } from '../../../../../src/universe/ages/face';
import { galaxySeed, starSeed } from '../../../../../src/universe/address';
import { WHOLE_UNIVERSE, placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { TWELVE_BANDS } from '../../../../../src/core/physics/light/spectrum/bands';

const universe = { seed: 42, how: NONE };
const star = [8, 12, 3, 0, 17] as const;
const galaxy = '10/14/-56/9/0';
const address = placeKey({ galaxy, star });
const spec = { seed: starSeed(galaxySeed(universe.seed, { level: 10, cell: [14, -56, 9], path: [0] }), star), mass: 1, age: 4.6, metals: 0 };
const ages: Plug = {
  id: 'ages', name: 'Ages', ticket: 'ages',
  gives: { ages: { open: async () => ({ of: async asked => {
    const parts = placeParts(asked.address);
    assert.isTrue(parts.ok);
    const state = stateAt({ spec, body: parts.value.body }, asked.moment);
    return state.ok ? state : failed({ kind: 'nothing-there', address: asked.address, what: state.error.kind });
  } }) } },
};
function lightTools(extra: Plug[] = [ages]) {
  const found = verbNamed('spectrum', plugs);
  assert.isDefined(found);
  const list = [found.plug, ...extra];
  expect(plugFaults(list)).toEqual([]);
  const take = facesFor(list, universe)(found.plug);
  const ask = (args: string[], flags: Record<string, string> = {}, moment = 0n) =>
    found.card.answer({ ...universe, address, moment, args, flags, take });
  return { take, ask, plug: found.plug };
}

it('registers a live spectrum, reports absent givers and never substitutes a sample', async () => {
  const { ask, take } = lightTools([]);
  expect(await ask(['at'])).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'ages' } });
  const face = await take('light');
  assert.isTrue(face.ok);
  const sky = await face.value.of({ address: WHOLE_UNIVERSE, moment: 0n });
  assert.isTrue(sky.ok);
  expect(sky.value.gives(TWELVE_BANDS[10]!)).toMatchObject({ ok: true, value: { family: 'first-light', status: 'shining' } });
  expect(await ask(['at', 'sample:star:7'])).toMatchObject({ ok: false });
});

it('asks one seeded system for infrared, visible and X-ray power with each contributor named', async () => {
  const { ask } = lightTools();
  const combined = await ask(['why', address], { band: 'mid-ir,visible,soft-xray' });
  assert.isTrue(combined.ok);
  const rows = (combined.value as { bands: { bandId: string; totalWatts: number; parts: { watts: number; mechanism: string }[] }[] }).bands;
  expect(rows.map(b => b.bandId)).toEqual(['mid-ir', 'visible', 'soft-xray']);
  for (const row of rows) {
    expect(row.totalWatts).toBeGreaterThan(0);
    expect(row.parts.every(p => p.mechanism.length > 0)).toBe(true);
    expect(row.parts.reduce((s, p) => s + p.watts, 0) / row.totalWatts).toBeCloseTo(1, 12);
    expect(await ask(['at'], { band: row.bandId })).toMatchObject({ ok: true, value: { bands: [row] } });
  }
});

it('follows dated bodies, sources and shares through the same face', async () => {
  const { take, ask } = lightTools();
  const state = stateAt({ spec }, 0n);
  assert.isTrue(state.ok);
  const planet = state.value.system!.system.bodies.find(b => b.kind === 'planet')!;
  const world = placeKey({ galaxy, star, body: planet.id });
  const host = placeKey({ galaxy, star, body: state.value.body!.id });
  const light = await take('light');
  assert.isTrue(light.ok);
  const visible = TWELVE_BANDS[5]!;
  const read = async (moment: bigint) => {
    const opened = await light.value.of({ address: host, moment });
    assert.isTrue(opened.ok);
    return opened.value.takes(visible);
  };
  const before = await read(0n);
  expect(before.ok).toBe(true);
  expect(await read(YEAR_STEPS * 1000000000n)).not.toEqual(before);
  expect(await read(0n)).toEqual(before);
  expect(await ask(['sources', world], { band: 'visible' })).toMatchObject({
    ok: true, value: { sources: [{ strong: expect.arrayContaining([expect.objectContaining({ address: host })]) }] },
  });
  expect(await ask(['at', placeKey({ galaxy, star, body: planet.id, thing: 'tree-5' })])).toMatchObject({
    ok: false, error: { kind: 'part-not-in-yet' },
  });
});

it('uses the jet power and axis of the dated hole, and reports a missing hole', async () => {
  const holeAges: Plug = {
    id: 'ages', name: 'Ages', ticket: 'ages',
    gives: { ages: { open: async () => ({ of: async asked => {
      const dated = stateAt({ spec: { ...spec, fed: .1 } }, asked.moment);
      assert.isTrue(dated.ok);
      return dated;
    } }) } },
  };
  const holes: Plug = {
    id: 'holes', name: 'Holes', ticket: 'holes',
    gives: { holes: { open: async () => ({ of: async () => ({ ok: true, value: {
      massSun: 10, spin: .6, eddington: .1, axis: [1, 0, 0], jetPowerW: 1e29, jetLengthKpc: 1, torusCover: 0,
    } }) }) } },
  };
  expect(await lightTools([holeAges]).ask(['at'])).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'holes' } });
  const answer = await lightTools([holeAges, holes]).ask(['at'], { band: 'full' });
  assert.isTrue(answer.ok);
  const jet = (answer.value as { bands: { parts: { axis: number[]; watts: number; direction: string }[] }[] }).bands[0]!.parts.find(p => p.direction === 'beamed')!;
  expect(jet.axis).toEqual([1, 0, 0]);
  expect(jet.watts / 1e29).toBeCloseTo(1, 6);
});

it('keeps a second sun in reflected light and sums the system from its children', async () => {
  const { ask } = lightTools();
  const state = stateAt({ spec }, 0n);
  assert.isTrue(state.ok);
  let watts = 0;
  for (const body of state.value.system!.system.bodies) {
    const key = placeKey({ galaxy, star, body: body.id });
    const child = await ask(['at', key], { band: 'visible' });
    assert.isTrue(child.ok);
    watts += (child.value as { sumAcrossBandsWatts: number }).sumAcrossBandsWatts;
  }
  const all = await ask(['at'], { band: 'visible' });
  assert.isTrue(all.ok);
  expect((all.value as { sumAcrossBandsWatts: number }).sumAcrossBandsWatts / watts).toBeCloseTo(1, 12);
  const { bodyLight } = await import('../../../../../src/makers/shared/light/adapters/system');
  const { gives } = await import('../../../../../src/makers/shared/light/face');
  const system = state.value.system!.system;
  const sun = state.value.body!;
  const world = system.bodies.find(b => b.kind === 'planet')!;
  const twin = { ...sun, id: 'second' };
  const positions = new Map<string, [number, number, number]>([[sun.id, [1e11, 0, 0]], [twin.id, [-1e11, 0, 0]], [world.id, [0, 0, 0]]]);
  const reflected = (binary: boolean) => {
    const record = bodyLight(world.id, world, { ...system, bodies: binary ? [sun, twin, world] : [sun, world] }, spec.age, positions);
    assert.isTrue(record.ok);
    const result = gives(record.value, 0n, TWELVE_BANDS[5]!);
    assert.isTrue(result.ok);
    return result.value.parts.find(p => p.name === 'Dayside reflected starlight')!.watts;
  };
  expect(reflected(true) / reflected(false)).toBeCloseTo(2, 12);
});

it('opens each field from the same dated light answer and propagates a missing giver', async () => {
  const { plug, take, ask } = lightTools();
  assert.isDefined(plug.fields);
  const fields = await plug.fields.open();
  const powers = fields.filter(f => f.id.startsWith('system.power.'));
  expect(powers).toHaveLength(TWELVE_BANDS.length);
  const asked = { address, moment: 500000000n * YEAR_STEPS };
  const field = powers.find(f => f.id === 'system.power.soft-xray')!;
  const sample = await field.from!(asked, take);
  assert.isTrue(sample.ok);
  const reading = await ask(['why'], { band: 'soft-xray' }, asked.moment);
  assert.isTrue(reading.ok);
  const watts = (reading.value as { sumAcrossBandsWatts: number }).sumAcrossBandsWatts;
  expect(sample.value({} as Parameters<typeof sample.value>[0])).toBe(watts);
  expect(await field.from!(asked, lightTools([]).take)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'ages' } });
  expect(new Set(fields.map(f => f.id)).size).toBe(fields.length);
});

it('resolves reflected starlight once along a delayed path, and keeps good readings beside shifted band faults', async () => {
  const { ask } = lightTools();
  const result = await ask(['sources', address], { band: 'gamma,visible,radio' });
  assert.isTrue(result.ok);
  const { sources } = result.value as { sources: { error?: { kind: string }; strong: { isEcho: boolean; extraEchoDelayS: number; parts: { name: string }[] }[] }[] };
  expect(sources).toHaveLength(3);
  expect(sources.some(row => row.error?.kind === 'outside-law')).toBe(true);
  const visible = sources[1]!.strong;
  expect(visible.some(light => light.isEcho && light.extraEchoDelayS > 0)).toBe(true);
  expect(visible.filter(s => !s.isEcho).flatMap(s => s.parts).some(part => part.name === 'Dayside reflected starlight')).toBe(false);
});

it('checks every reported watt against the named parts and refuses noncanonical keys before asking ages', async () => {
  const { ask, take } = lightTools();
  const report = await ask(['doctor', address]);
  expect(report).toMatchObject({ ok: true, value: { checkedBands: TWELVE_BANDS.length, address, state: 'healthy' } });
  const light = await take('light');
  assert.isTrue(light.ok);
  expect(await light.value.of({ address: 'galaxy:' + address, moment: 0n })).toMatchObject({
    ok: false, error: { kind: 'nothing-there' },
  });
  const opened = await light.value.of({ address, moment: 0n });
  assert.isTrue(opened.ok);
  const emitted = opened.value.gives(TWELVE_BANDS[5]!);
  assert.isTrue(emitted.ok);
  const { validateGivesReading } = await import('../../../../../src/makers/shared/light/reading');
  const missing = validateGivesReading({ ...emitted.value, parts: [] });
  expect(missing).toMatchObject({ ok: false, error: { kind: 'unattributed-power', address, bandId: 'visible' } });
});

it('answers for the same local receiver in lamps, why and doctor and reports unavailable feeds', async () => {
  const { ask, plug, take } = lightTools();
  const state = stateAt({ spec }, 0n);
  assert.isTrue(state.ok);
  const planet = state.value.system!.system.bodies.find(b => b.kind === 'planet')!;
  const world = placeKey({ galaxy, star, body: planet.id });
  const flags = { direction: '1,0,0', cell: '10', height: '80000', pixel: '0.001', band: 'visible' };
  const lamps = await ask(['lamps', world], flags);
  assert.isTrue(lamps.ok, JSON.stringify(lamps.ok ? null : lamps.error));
  const { bands } = lamps.value as { bands: { lamps: { beams: { address: string }[] }; totalIrradianceWm2: number }[] };
  expect(bands[0]!.lamps.beams.every(beam => beam.address.startsWith(galaxy))).toBe(true);
  const { totalIrradianceWm2 } = bands[0]!;
  expect(await ask(['why', world], flags)).toMatchObject({ ok: true, value: { bands: [{ totalIrradianceWm2, paths: expect.any(Array) }] } });
  expect(await ask(['doctor', world], flags)).toMatchObject({ ok: true, value: { state: 'healthy', bands: [{ totalIrradianceWm2 }] } });
  expect(await ask(['lamps', world], { ...flags, direction: '0,0,0' })).toMatchObject({ ok: false, error: { kind: 'usage' } });
  expect(await ask(['lamps', world], { ...flags, from: 'fire' })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'crust' } });
  const field = (await plug.fields!.open()).find(f => f.id === 'ground.lamps.visible')!;
  expect(await field.from!({ address: world, moment: 0n }, take)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'ground' } });
  const glowField = (await plug.fields!.open()).find(f => f.id === 'ground.glow.flux')!;
  assert.isDefined(glowField);
  expect(glowField.unit).toBe('W/m²');
  expect(await glowField.from!({ address: world, moment: 0n }, take)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'ground' } });
});

it('registers reads, glow verb, glow-sources view and live doctor with zero plug faults', async () => {
  expect(plugFaults(plugs)).toEqual([]);
  const found = verbNamed('glow', plugs);
  assert.isDefined(found);
  expect(found.plug.id).toBe('light');
  for (const face of ['ground', 'crust', 'weather', 'life', 'peoples', 'works', 'climate', 'ages', 'stars', 'star-life', 'magnetism'] as const) {
    expect(found.plug.reads).toContain(face);
    expect(found.plug.gives?.light?.from).toContain(face);
  }
  const { take } = lightTools();
  const toolPlug = plugs.find(p => p.id === 'light')!;
  const doc = await toolPlug.doctor?.({ ...universe, address: WHOLE_UNIVERSE, moment: 0n }, take);
  expect(doc).toMatchObject({ state: 'healthy' });
  const hot = await toolPlug.doctor?.({ ...universe, address, moment: 0n }, take);
  expect(hot).toMatchObject({ state: 'healthy' });
});
