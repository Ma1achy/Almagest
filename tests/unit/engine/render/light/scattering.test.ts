import { expect, it } from 'vitest';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { scatteringOf, visibleCoefficients } from '../../../../../src/core/physics/matter/substances/tables/scattering';
import { pile } from '../../../../../src/core/physics/matter/substances/pile';

function record(id: string) {
  const stuff = stuffById(id);
  if (!stuff.ok) throw Error(id);
  return scatteringOf(stuff.value);
}

it('keeps units and evidence with reduced three-band coefficients', () => {
  for (const id of ['light skin', 'dark skin', 'flesh', 'apple', 'whole milk', 'marble']) {
    expect(visibleCoefficients(id)).toMatchObject({ ok: true, value: { estimated: true, source: expect.stringContaining('Jensen') } });
  }
  expect(record('marble')).toMatchObject({ ok: true, value: { scatterPerM: [2190, 2620, 3000] } });
  expect(visibleCoefficients('fictitious')).toMatchObject({ ok: false, error: { kind: 'missing-optics' } });
});

it('uses the existing leaf, ice, wood, wax, grain and coat data and marks estimates', () => {
  for (const id of ['dead leaf', 'oak timber', 'oak leaf', 'wild leaf green 0', 'wild leaf brown 0', 'wild petal yellow', 'grey wood', 'fine snow',
    'old snow', 'bubbly ice', 'hydrocarbon wax', 'beach sand', 'leaf tissue', 'leaf vein', 'moss coat', 'grey lichen', 'canvas']) {
    const result = record(id);
    if (!result.ok) throw Error(JSON.stringify(result.error));
    const data = result.value;
    expect(data.estimated).toBe(true);
    expect(data.scatterPerM.every(x => x > 0)).toBe(true);
    expect(data.lossPerM.every(x => x > 0 && Number.isFinite(x))).toBe(true);
  }
  const snow = record('fine snow');
  if (!snow.ok) throw Error(snow.error.what);
  expect(pile(1 + snow.value.lossPerM[1] / snow.value.scatterPerM[1])).toBeCloseTo(0.97, 9);
  expect(record('bubbly ice')).toMatchObject({ ok: true, value: { source: expect.stringContaining('Warren') } });
  expect(record('beach sand')).toMatchObject({ ok: true, value: { source: expect.stringContaining('grain area') } });
  expect(record('iron')).toMatchObject({ ok: false, error: { kind: 'missing-optics' } });
  expect(record('grey')).toMatchObject({ ok: false, error: { what: 'scattering per metre' } });
});
