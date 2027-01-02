import { expect, it, vi } from 'vitest';
import { succeeded } from '../../../src/core/result';
import { USUAL_UNIVERSE } from '../../../src/core/random/universe';
import type { Faces, PlaceAsked } from '../../../src/universe/address/faces';
import { placeKey } from '../../../src/universe/address/place-key';
import { NONE } from '../../../src/universe/common';
import type { SystemAtMoment } from '../../../src/universe/births/types';
import { birthSteps } from '../../../src/session/inquiry/facts/formation';
import { formatFactLines } from '../../../src/session/inquiry/cause-panel';
import type { FactStep, Facts } from '../../../src/session/inquiry/gives';
import inquiry from '../../../src/session/inquiry/plug';
import { facesFor } from '../../../src/session/plug/faces';
import type { Plug } from '../../../src/session/plug/contract';

const galaxy = '10/273/448/247/0', star = [8, 12, 3, 0, 17] as const, body = 'A1';
const ground = { face: 0, level: 1, i: 0, j: 0 };
const address = placeKey({ galaxy, star, body, ground, thing: 'species:shell-5' });
const moment = 42n;
const sun = { id: 'A', kind: 'star', mass: 15, radius: 3, temperature: 5500, name: 'Ann' };
const world = { id: body, kind: 'planet', make: 'sea', about: 'A', mass: 8, radius: 4, warmth: 280, name: 'Well' };
const system = { bodies: [sun, { ...sun, id: 'B', name: 'Ash' }, world], pairs: [], spec: { seed: 12 } };
const give = <F extends keyof Faces>(face: F, of: (place: PlaceAsked) => unknown): Plug => ({
  id: face, name: face, ticket: 'test', gives: { [face]: { open: async () => ({ of: async (place: PlaceAsked) => succeeded(of(place)) }) } },
});

it('uses the registered faces to trace a named species at the requested date and tile', async () => {
  const nebula = { coreMassKg: 40, dustMassKg: 2, freeFallMyr: 3 };
  const estimate = vi.fn(() => succeeded({ stage: 'reef', ageGyr: 5, species: [{
    record: { id: 'shell-5', name: 'Glass shell', body: { massKg: { value: 2 } }, divergedGyr: 3, causes: ['Feeding on reefs'] },
    densityPerKm2: 6,
  }] }));
  const providers = [
    give('galaxy', () => ({ record: { shape: { kind: 'spiral' }, causes: { haloMassMsun: 100, stellarMassMsun: 10, cosmicTimeGyr: 13 } } })),
    give('ages', () => ({ changes: [{ what: 'born', moment: -20n, why: 'Gas cooled into the halo' }], galaxy: { record: { place: { cell: [1, 2, 3], offset: [0, 0, 0] } } } })),
    give('web', () => ({ overdensity: () => succeeded(0.4) })),
    give('births', () => ({ system, birthMoment: -18n, cloud: nebula, discs: [{ hostId: 'A', lifetimeMyr: 5, targetHostMassKg: 15 }],
      embryos: [{ bodyId: body, hostId: 'A', formedAu: 2, finalMassKg: 8 }], events: [{ kind: 'disc-birth', targetId: 'A', peakMoment: -16n }, { kind: 'pebble-isolation', targetId: body, peakMoment: -13n }] })),
    give('planet', () => ({ body: world, system, gravityMS2: 9, meanK: 280, airPa: 1000 })),
    give('ground', () => ({ at: () => succeeded({ reliefM: 12, figureRiseM: 0, rockId: 'basalt' }) })),
    give('climate', () => ({ at: () => succeeded({ zoneName: 'marine', annualMeanKelvin: 280, annualRainMYr: 2 }) })),
    give('waters', () => ({ at: () => succeeded({ bodyKind: 'sea', depthM: 10, saltGKg: 2, why: 'Water covers the basin' }) })),
    give('life', asked => { expect(asked.moment).toBe(moment); expect(asked.address).toBe(placeKey({ galaxy, star, body })); return { web: estimate }; }),
    give('changes', asked => ({ value: () => asked.address === address ? 'Clear shell' : undefined,
      records: asked.address === address ? [{ op: 'set', field: 'name', since: '41', value: 'Clear shell' }] : [] })),
  ];
  const reader: Plug = { id: 'test', name: 'Test', ticket: 'test', reads: ['facts'] };
  const take = facesFor([...providers, inquiry, reader], { seed: 17, how: NONE })(reader);
  const why = inquiry.verbs.find(verb => verb.name === 'why')!;
  const answer = await why.answer({ args: [address], flags: {}, seed: 17, how: NONE, moment, address: null, take });
  expect(answer).toMatchObject({ ok: true, value: {
    name: { name: 'Clear shell' }, address, moment,
    nearby: expect.arrayContaining([{ address, name: { name: 'Clear shell', full: expect.any(String) }, numbers: expect.any(Array), tags: expect.any(Array) }]),
    unavailable: expect.arrayContaining([{ address: placeKey({ galaxy, star, body, ground }), stage: 'storm', fault: expect.objectContaining({ kind: 'not-in-yet' }) }]),
  } });
  if (!answer.ok) throw Error(JSON.stringify(answer.error));
  const { steps, name } = answer.value as Pick<Facts, 'name'> & { steps: FactStep[] };
  expect(steps.map(step => step.stage)).toEqual(['change', 'species', 'life', 'sea', 'climate', 'ground', 'planet', 'disc', 'star', 'cloud', 'galaxy', 'web']);
  expect(steps.map(step => step.from)).toEqual(steps.map((_, i) => i + 1 < steps.length ? [steps[i + 1]!.stage] : []));
  expect(steps.find(step => step.stage === 'cloud')).toMatchObject({ moment: -18n, numbers: [{ what: 'Core mass', value: 40, unit: 'kg' }, { what: 'Dust mass', value: 2, unit: 'kg' }, { what: 'Free fall', value: 3, unit: 'Myr' }] });
  expect(steps.find(step => step.stage === 'disc')).toMatchObject({ moment: -16n });
  expect(steps.find(step => step.stage === 'planet')).toMatchObject({ numbers: expect.arrayContaining([{ what: 'Radius', value: 4, unit: 'm' }]) });
  const panel = formatFactLines({ name, steps });
  expect(panel[0]).toContain('Clear shell');
  expect(panel).toContainEqual(expect.stringMatching(/cloud.*-18 ticks.*Core mass 40 kg.*Free fall 3 Myr/));
  expect(estimate).toHaveBeenCalledWith({ direction: expect.any(Array), cellM: 4 });
  const there = await take('facts');
  if (!there.ok) throw Error(JSON.stringify(there.error));
  const opened = await there.value.of({ address: placeKey({ galaxy, star }), moment });
  expect(opened).toMatchObject({ ok: true, value: { nearby: expect.arrayContaining([
    expect.objectContaining({ address: placeKey({ galaxy, star, body }), tags: expect.arrayContaining(['planet', 'two-suns', 'ocean']) }),
  ]) } });
});

it('returns a named fault when the requested thing has no giver', async () => {
  const reader: Plug = { id: 'test', name: 'Test', ticket: 'test', reads: ['facts'] };
  const take = facesFor([inquiry, reader], { seed: 17, how: NONE })(reader);
  const facts = await take('facts');
  expect(facts.ok && await facts.value.of({ address, moment })).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'planet' } });
  expect(facts.ok && await facts.value.of({ address: '', moment })).toMatchObject({ ok: true, value: { numbers: expect.arrayContaining([
    { what: 'Seed', value: 17, unit: 'seed' },
  ]) } });
});

it('does not attribute an ejected world to the placeholder cloud in a drifter snapshot', () => {
  const drifter = { stage: 'drifter', birthMoment: -18n, company: { drifter: { origin: 'binary-ejection' } },
    system: { ...system, bodies: [world] }, cloud: { coreMassKg: 40, dustMassKg: 2, freeFallMyr: 3 }, discs: [], embryos: [], events: [],
  } as unknown as SystemAtMoment;
  const chain = birthSteps({ address, moment }, { galaxy, star, body }, succeeded(drifter));
  expect(chain.map(({ stage, value, fault }) => ({ stage, value, fault }))).toEqual([
    { stage: 'drifter', value: 'binary-ejection', fault: undefined },
    { stage: 'cloud', value: 'not in yet', fault: { kind: 'part-not-in-yet', what: 'Birth cloud of this drifter' } },
  ]);
});

it('reads the seeded home galaxy through its real plug and accepts its catalogue number', async () => {
  const { default: galaxies } = await import('../../../src/makers/cosmos/galaxy/laws/plug');
  const take = facesFor([inquiry, galaxies], { seed: USUAL_UNIVERSE, how: NONE })(inquiry);
  const card = inquiry.verbs.find(verb => verb.name === 'facts')!;
  const ask = { args: [galaxy], flags: {}, seed: USUAL_UNIVERSE, how: NONE, moment: 0n, address: null, take };
  const first = await card.answer(ask);
  if (!first.ok) throw Error(JSON.stringify(first.error));
  expect(first).toMatchObject({ ok: true, value: { address: galaxy, number: expect.stringMatching(/^UnG /), numbers: expect.arrayContaining([
    { what: 'Halo mass', value: expect.any(Number), unit: 'solar masses' },
    { what: 'Star formation', value: expect.any(Number), unit: 'solar masses/year' },
    { what: 'Cold gas share', value: expect.any(Number), unit: 'fraction' },
    { what: 'Spiral arms', value: expect.any(Number), unit: 'count' },
    { what: 'Arm pitch', value: expect.any(Number), unit: 'degrees' },
    { what: 'Bar strength', value: expect.any(Number), unit: 'fraction' },
    { what: 'Bulge share', value: expect.any(Number), unit: 'fraction' },
  ]) } });
  expect(await card.answer({ ...ask, args: [(first.value as { number: string }).number.toLowerCase()] })).toEqual(first);
});
