import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import catalogue from '../../../src/search/plug';
import type { FactPreview, Facts } from '../../../src/session/inquiry/gives';
import { facesFor } from '../../../src/session/plug/faces';
import type { Plug } from '../../../src/session/plug/contract';
import { NONE } from '../../../src/universe/common';
import { placeKey } from '../../../src/universe/address/place-key';
import type { AgeState } from '../../../src/universe/ages/face';
import type { Vec3 } from '../../../src/universe/interface';

const galaxy = '10/273/448/247/0', star = [8, 12, 3, 0, 17] as const, body = 'A1';
const ground = { face: 0, level: 1, i: 0, j: 0 };
const scope = placeKey({ galaxy, star, body, ground });
const moment = 43n;
const candidate = (thing: string, name: string, tags: string[]): FactPreview => ({
  address: placeKey({ galaxy, star, body, ground, thing }), name: { name, full: `${name}, Well` }, tags, numbers: [],
});
const shell = candidate('species:shell-5', 'Glass shell', ['species']);
const town = candidate('town:6', 'Glass hill', ['town']);
const groundPreview = { address: scope, name: { name: 'Ground', full: 'Ground, Well' }, tags: ['ground'], numbers: [] };
const why = () => succeeded([]);
const missing = { address: scope, stage: 'storm', fault: { kind: 'not-in-yet' as const, face: 'weather', asker: 'facts' } };
const data: Facts = { ...groundPreview, moment, number: null, nearby: [shell, town], unavailable: [missing], why };

it('filters actual previews by name and tag and marks the result without travelling', async () => {
  const providers: Plug = { id: 'fixture-facts', name: 'Facts fixture', ticket: 'test', gives: {
    facts: { open: async () => ({ of: async asked => {
      expect(asked.moment).toBe(moment);
      return asked.address === scope ? succeeded(data) : failed({ kind: 'nothing-there', address: asked.address, what: 'No fixture' });
    } }) },
  } };
  const take = facesFor([catalogue, providers], { seed: 17, how: NONE })(catalogue);
  const go = vi.fn(), look = vi.fn();
  const card = catalogue.verbs.find(verb => verb.name === 'find')!;
  const out = await card.answer({ take, seed: 17, how: NONE, moment, args: ['glass'], flags: { tags: 'species' }, address: scope,
    visit: { camera: vi.fn(), go, look, setMoment: vi.fn(), change: vi.fn() } });
  expect(out).toMatchObject({ ok: true, value: { matches: [shell], marks: [{ address: shell.address, label: shell.name.name, moment }], unavailable: [missing] } });
  expect(go).not.toHaveBeenCalled();
  expect(look).not.toHaveBeenCalled();
  const byTag = await card.answer({ take, seed: 17, how: NONE, moment, args: ['towns'], flags: {}, address: scope });
  expect(byTag).toMatchObject({ ok: true, value: { matches: [town] } });
});

it('returns a missing facts face as a named fault', async () => {
  const take = facesFor([catalogue], { seed: 17, how: NONE })(catalogue);
  const card = catalogue.verbs.find(verb => verb.name === 'find')!;
  const out = await card.answer({ take, seed: 17, how: NONE, moment, args: ['species'], flags: {}, address: scope });
  expect(out).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'facts' } });
});

it('queries the web in Mpc and the star tree in pc and marks only returned addresses', async () => {
  const galaxyAddress = { level: 10, cell: [273, 448, 247] as [number, number, number], path: [0] };
  const galaxies = vi.fn(() => [{ address: galaxyAddress, atMpc: [0, 1, 0] as Vec3, haloMassSun: 100, starMassSun: 20 }]);
  const stars = vi.fn(() => [{ address: placeKey({ galaxy, star }), place: star, atPc: [0, 6, 0] as Vec3, massSun: 3, ageGyr: 4 }]);
  const age = { galaxy: { record: { place: { cell: [3, 4, 5], offset: [0, 0, 0] } } } } as unknown as AgeState;
  const providers: Plug = { id: 'fixture-catalogue', name: 'Catalogue fixture', ticket: 'test', gives: {
    web: { open: async () => ({ of: async () => succeeded({ galaxies, overdensity: vi.fn(), flowKmS: vi.fn() }) }) },
    ages: { open: async () => ({ of: async () => succeeded(age) }) },
    'star-tree': { open: async () => ({ of: async () => succeeded({ near: stars, starsPerPc3: vi.fn() }) }) },
  } };
  const take = facesFor([catalogue, providers], { seed: 17, how: NONE })(catalogue);
  const card = catalogue.verbs.find(verb => verb.name === 'find')!;
  const ask = { take, seed: 17, how: NONE, moment, address: null };
  const wide = await card.answer({ ...ask, args: ['galaxies', galaxy], flags: { 'within-mpc': '2' } });
  expect(galaxies).toHaveBeenCalledWith([3, 4, 5], 2, expect.any(Number));
  expect(wide).toMatchObject({ ok: true, value: { marks: [{ address: galaxy, label: expect.stringMatching(/^UnG /), moment }] } });
  const local = await card.answer({ ...ask, args: ['stars', galaxy], flags: { 'within-pc': '8' } });
  expect(stars).toHaveBeenCalledWith([0, 0, 0], 8, expect.any(Number));
  expect(local).toMatchObject({ ok: true, value: { marks: [{ address: placeKey({ galaxy, star }), label: expect.stringMatching(/^UnS /), moment }] } });
});

it('follows stars to living populations and reports missing histories without treating ruins as people', async () => {
  const worlds = ['A1', 'A2', 'A3'].map(id => ({ kind: 'planet', air: 100000, id }));
  const age = { system: { system: { bodies: worlds } } } as unknown as AgeState;
  const home = placeKey({ galaxy, star, body });
  const provider: Plug = { id: 'survey', name: 'Survey', ticket: 'test', gives: {
    ages: { open: async () => ({ of: async () => succeeded(age) }) },
    'star-tree': { open: async () => ({ of: async () => succeeded({
      near: () => [{ address: placeKey({ galaxy, star }), place: star, atPc: [0, 6, 0] as Vec3, massSun: 3, ageGyr: 4 }],
      starsPerPc3: vi.fn(),
    }) }) },
    'native-peoples': { open: async () => ({ of: async asked => {
      expect(asked.moment).toBe(moment);
      const alive = asked.address === home;
      if (asked.address.endsWith('A3')) return failed({ kind: 'part-not-in-yet', what: 'dated life' });
      return succeeded({ census: { alive, populationCount: alive ? 437 : 0, stage: alive ? 'farming' : 'ruins' } } as unknown as import('../../../src/makers/built/settlements/gives').NativePeople);
    } }) },
  } };
  const how = { ...NONE, peoples: 1 };
  const take = facesFor([catalogue, provider], { seed: 17, how })(catalogue);
  const answer = await catalogue.verbs[0].answer({ take, seed: 17, how, moment, address: null,
    args: ['people', galaxy], flags: { 'within-pc': '1000' } });
  expect(answer).toMatchObject({ ok: true, value: {
    matches: [{ address: home, numbers: [{ value: 437, unit: 'people' }] }],
    marks: [{ address: home, moment }], unavailable: [{ fault: { what: 'dated life' } }],
  } });
});
