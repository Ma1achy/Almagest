import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../src/core/result';
import { guideFace } from '../../../src/guide/face';
import { guideFields } from '../../../src/guide/fields';
import { guideVerb } from '../../../src/guide/verb';
import type { PlaceWeb } from '../../../src/makers/life/biospheres/web';
import { plugs } from '../../../src/session/plug/cards';
import type { Plug } from '../../../src/session/plug/contract';
import { facesFor } from '../../../src/session/plug/faces';
import { plugFaults } from '../../../src/session/plug/register';
import type { Facts } from '../../../src/session/inquiry/gives';
import type { FaceName, Faces, Take } from '../../../src/universe/address/faces';
import { NONE } from '../../../src/universe/common';
import { valueOf } from '../names/value';

const SAMPLE_ADDRESS = '10/273/448/247/0>0/0/0/0/0>Earth';

function mockTake(map: Partial<{ [K in FaceName]: Faces[K] }>): Take {
  return async <F extends FaceName>(face: F) => {
    const found = map[face];
    return found ? succeeded(found) : failed({ kind: 'not-in-yet', face, asker: 'field-guide' });
  };
}

function fakeFacts(): Facts {
  return {
    address: SAMPLE_ADDRESS,
    moment: 0n,
    name: { name: 'Earth', full: 'Earth, Sun, Milky Way' },
    tags: ['planet', 'ocean world'],
    numbers: [
      { what: 'Mass', value: 5.9722e24, unit: 'kg' },
      { what: 'Radius', value: 6.371e6, unit: 'm' },
      { what: 'Mean warmth', value: 288, unit: 'K' },
    ],
    number: 'MW-0-Earth',
    nearby: [{
      address: '10/273/448/247/0>0/0/0/0/0>Moon',
      name: { name: 'Moon', full: 'Moon, Sun, Milky Way' },
      tags: ['moon', 'rock world'],
      numbers: [{ what: 'Radius', value: 1.7374e6, unit: 'm' }],
    }],
    why: () => succeeded([]),
  };
}

describe('true-universe field guide', () => {
  it('registers the field-guide plug cleanly and opens the guide face', async () => {
    expect(plugs.some(plug => plug.id === 'field-guide')).toBe(true);
    expect(plugFaults(plugs).filter(line => line.includes('field-guide') || line.includes('guide'))).toEqual([]);
    const reader: Plug = { id: 'guide-reader', name: 'Guide reader', ticket: 'test', reads: ['guide'] };
    const opened = await facesFor([...plugs, reader], { seed: 7, how: NONE })(reader)('guide');
    expect(opened.ok).toBe(true);
  });

  it('builds entries from real facts and fills from photographs without inventing maps', async () => {
    const take = mockTake({ facts: { of: async () => succeeded(fakeFacts()) } });
    const face = guideFace(take, { seed: 7, how: NONE });
    const opened = await face.of({ address: SAMPLE_ADDRESS, moment: 0n });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const systemEntries = opened.value.entries('system');
    expect(systemEntries.map(e => e.title)).toEqual(['Earth', 'Moon']);
    expect(systemEntries.every(e => !e.found)).toBe(true);
    expect(opened.value.entries('life')).toEqual([]);
    expect(opened.value.entries('people')).toEqual([]);

    const discoveryField = guideFields[0]!;
    expect(discoveryField.reads).toEqual([]);
    expect(discoveryField.faces).toEqual(['guide']);
    const discoveries = valueOf(await discoveryField.from!({ address: SAMPLE_ADDRESS, moment: 0n }, mockTake({ guide: face })));
    expect(discoveries({} as Parameters<typeof discoveries>[0])).toBe(0);

    const news = opened.value.photograph!({
      id: 'plate-1',
      time: 42n,
      band: 'visible',
      width: 1600,
      height: 1000,
      span: 0,
      sights: [{ id: SAMPLE_ADDRESS, pixels: 40000, across: 240, whole: 40000, blur: 1, light: 0.4, signal: 40, distance: 1e7 }],
    });
    expect(news).toMatchObject([{ page: SAMPLE_ADDRESS, opened: true, learned: ['plain'] }]);
    const earth = opened.value.entries('system').find(e => e.id === SAMPLE_ADDRESS)!;
    expect(earth.found).toBe(true);
    expect(earth.lines?.[0]?.text).toContain('288 K');
    expect(discoveries({} as Parameters<typeof discoveries>[0])).toBe(1);

    const saved = opened.value.exportBook!();
    const reopened = guideFace(take, { seed: 7, how: NONE });
    const second = await reopened.of({ address: SAMPLE_ADDRESS, moment: 0n });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.importBook!(saved)).toEqual({ ok: true, value: 1 });
    expect(second.value.entries('system').find(e => e.id === SAMPLE_ADDRESS)?.found).toBe(true);
  });

  it('reports unavailable faces honestly and reads life only when imagined life is enabled', async () => {
    const missingTake: Take = async face => failed({ kind: 'not-in-yet', face, asker: 'field-guide' });
    const missingFace = guideFace(missingTake, { seed: 7, how: { ...NONE, imagined: 1, peoples: 1 } });
    const missing = await missingFace.of({ address: SAMPLE_ADDRESS, moment: 0n });
    expect(missing.ok).toBe(true);
    if (!missing.ok) return;
    expect(missing.value.unavailable?.map(u => u.face)).toEqual(['facts', 'life', 'peoples']);
    expect(missing.value.entries('universe').length).toBeGreaterThan(50);
    expect(missing.value.entries('life')).toEqual([]);

    const sampleWeb = {
      address: SAMPLE_ADDRESS,
      moment: 0n,
      ageGyr: 4.5,
      stage: 'forest',
      species: [{
        record: {
          id: 'sp-moss',
          name: 'Shore Moss',
          role: 'producer',
          body: { massKg: { value: 0.4, unit: 'kg', range: [0.1, 1] }, heightM: { value: 0.15, unit: 'm', range: [0.05, 0.4] } },
        },
        densityPerKm2: 1200,
        trophicLevel: 1,
        speedMS: 0,
        groupSize: 1,
      }],
    } as unknown as PlaceWeb;
    const lifeTake = mockTake({
      facts: { of: async () => succeeded(fakeFacts()) },
      life: { of: async () => succeeded({ web: () => succeeded(sampleWeb), numbers: () => failed({ kind: 'part-not-in-yet', what: 'numbers' }), fuels: () => failed({ kind: 'part-not-in-yet', what: 'fuels' }) }) },
    });
    const living = await guideFace(lifeTake, { seed: 7, how: { ...NONE, imagined: 1 } }).of({ address: SAMPLE_ADDRESS, moment: 0n });
    expect(living.ok).toBe(true);
    if (!living.ok) return;
    expect(living.value.entries('life').map(e => e.title)).toEqual(['Shore Moss']);
  });

  it('answers guide verb actions including atlas draw through the records face', async () => {
    const reader: Plug = { id: 'verb-reader', name: 'Verb reader', ticket: 'test', reads: ['guide', 'records', 'facts', 'life', 'peoples'] };
    const take = facesFor([...plugs, reader], { seed: 7, how: NONE })(reader);
    const ask = (...args: string[]) => guideVerb({ args, flags: {}, seed: 7, how: NONE, moment: 0n, address: SAMPLE_ADDRESS, take });

    const check = await ask('check');
    expect(check.ok && (check.value as { ok: boolean }).ok).toBe(true);
    const atlas = await ask('atlas');
    expect(atlas.ok && (atlas.value as { count: number }).count).toBe(256);
    const drawn = await ask('atlas', 'draw', '19');
    expect(drawn.ok && (drawn.value as { author: string }).author).toBe('grown');
    const entries = await ask('entries', 'universe');
    expect(entries.ok && (entries.value as { count: number }).count).toBeGreaterThan(50);
    const why = await ask('why');
    expect(why.ok).toBe(true);
  });
});
