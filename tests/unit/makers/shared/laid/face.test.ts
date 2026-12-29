import { describe, expect, it } from 'vitest';
import { USUAL_UNIVERSE } from '../../../../../src/core/random/universe';
import { laidFace } from '../../../../../src/makers/shared/laid/face';
import { hiddenFindAt } from '../../../../../src/makers/shared/laid/finds';
import { publicKeptPlaces } from '../../../../../src/makers/shared/laid/kept';
import { HOME_GALAXY_KEY, HOME_SYSTEM_KEY } from '../../../../../src/makers/shared/laid/real-sky';
import { laidVerb } from '../../../../../src/makers/shared/laid/verb';
import { plugs } from '../../../../../src/session/plug/cards';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugFaults } from '../../../../../src/session/plug/register';
import { NONE, type Common } from '../../../../../src/universe/common';

const withSystems = (systems: Record<string, number>): Common => ({ ...NONE, systems });

describe('laid records over addresses', () => {
  it('registers the laid-records plug cleanly and gives the laid face', async () => {
    expect(plugs.some(plug => plug.id === 'laid-records')).toBe(true);
    expect(plugFaults(plugs).filter(line => line.includes('laid-records') || line.includes('laid'))).toEqual([]);
    const reader: Plug = { id: 'laid-reader', name: 'Laid reader', ticket: 'test', reads: ['laid'] };
    const opened = await facesFor([...plugs, reader], { seed: USUAL_UNIVERSE, how: NONE })(reader)('laid');
    expect(opened.ok).toBe(true);
  });

  it('gives the home sky with its 8,785 real Hipparcos stars blending smoothly into generated stars', async () => {
    const face = laidFace({ seed: USUAL_UNIVERSE, how: NONE });
    const home = await face.of({ address: HOME_GALAXY_KEY, moment: 0n });
    expect(home.ok).toBe(true);
    if (!home.ok) return;
    expect(home.value.layer).toBe('real-sky');
    expect(home.value.nearStars).toHaveLength(8785);
    expect(home.value.skyBlend).toBeDefined();
    const blend = home.value.skyBlend!;
    expect(blend.catalogueShareAt(0.01, 0, 1e-4)).toBeCloseTo(1, 5);
    expect(blend.catalogueShareAt(3.0, 0, 1e-4)).toBe(0);
    for (const distanceKpc of [0.005, 0.05, 0.25, 0.8, 1.6, 1.9, 2.5]) {
      const cat = blend.catalogueShareAt(distanceKpc, 0.02, 1e-5);
      const proc = blend.proceduralShareAt(distanceKpc, 0.02, 1e-5);
      expect(cat + proc).toBeCloseTo(1, 12);
    }
    const solar = await face.of({ address: HOME_SYSTEM_KEY, moment: 0n });
    expect(solar.ok).toBe(true);
    if (!solar.ok) return;
    expect(solar.value.system?.bodies.map(b => b.id)).toEqual([
      'Sun', 'Mercury', 'Venus', 'Earth', 'Moon', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune',
    ]);
    expect(home.value.surveys?.some(row => row.heldOut)).toBe(true);
  });

  it('returns nothing-there when the layer is off or on another universe seed', async () => {
    const offFace = laidFace({ seed: USUAL_UNIVERSE, how: withSystems({ 'laid-records.realSky': 0, 'laid-records.keptPlaces': 0 }) });
    expect((await offFace.of({ address: HOME_GALAXY_KEY, moment: 0n })).ok).toBe(false);
    expect((await offFace.of({ address: HOME_SYSTEM_KEY, moment: 0n })).ok).toBe(false);
    expect((await offFace.of({ address: 'kept:little-system', moment: 0n })).ok).toBe(false);

    const otherSeed = laidFace({ seed: 12345, how: NONE });
    expect((await otherSeed.of({ address: HOME_GALAXY_KEY, moment: 0n })).ok).toBe(false);
  });

  it('serves kept places including the little system and 4546B deterministically in any order', async () => {
    const face = laidFace({ seed: USUAL_UNIVERSE, how: NONE });
    const places = publicKeptPlaces();
    expect(places.map(p => p.id)).toContain('little-system');
    expect(places.map(p => p.id)).toContain('world-4546b');
    expect(places.length).toBeGreaterThanOrEqual(8);

    const forward = await Promise.all(places.map(p => face.of({ address: p.address, moment: 0n })));
    const reverse = (await Promise.all([...places].reverse().map(p => face.of({ address: p.address, moment: 0n })))).reverse();
    expect(JSON.stringify(forward)).toBe(JSON.stringify(reverse));

    const little = await face.of({ address: 'kept:little-system', moment: 0n });
    expect(little.ok).toBe(true);
    if (!little.ok) return;
    expect(little.value.system?.bodies).toHaveLength(17);
    expect(little.value.kept?.credit).toContain('Kerbal Space Program');

    const ocean = await face.of({ address: 'kept:world-4546b', moment: 0n });
    expect(ocean.ok).toBe(true);
    if (!ocean.ok) return;
    expect(ocean.value.system?.bodies.some(b => b.id === '4546B')).toBe(true);
    expect(ocean.value.kept?.credit).toContain('Subnautica');
  });

  it('keeps small finds completely hidden from public lists and verbs', async () => {
    let findAddress: string | undefined;
    for (let n = 0; n < 30000; n++) {
      const candidate = `${HOME_GALAXY_KEY}>0/3/0/0/${100 + n}>A1`;
      if (hiddenFindAt(7, candidate)) { findAddress = candidate; break; }
    }
    expect(findAddress).toBeDefined();

    const keptOut = await laidVerb({ args: ['kept'], seed: 7, how: NONE, moment: 0n, address: null });
    expect(keptOut.ok).toBe(true);
    expect(JSON.stringify(keptOut)).not.toMatch(/find|slow-stones|dry-boat|standing-stone|long-table|fallen-wood|low-wall/i);

    const atFind = await laidVerb({ args: ['at', findAddress!], seed: 7, how: NONE, moment: 0n, address: null });
    expect(atFind.ok).toBe(true);
    if (atFind.ok) expect((atFind.value as { layer: string }).layer).toBe('seed');

    const skyOut = await laidVerb({ args: ['sky', '0.05', '1e-6'], seed: USUAL_UNIVERSE, how: NONE, moment: 0n, address: null });
    expect(skyOut.ok).toBe(true);
    const checkOut = await laidVerb({ args: ['check'], seed: USUAL_UNIVERSE, how: NONE, moment: 0n, address: null });
    expect(checkOut.ok && (checkOut.value as { ok: boolean }).ok).toBe(true);
    const surveyOut = await laidVerb({ args: ['surveys'], seed: USUAL_UNIVERSE, how: NONE, moment: 0n, address: null });
    expect(surveyOut.ok && (surveyOut.value as { count: number }).count).toBeGreaterThanOrEqual(7);
  });
});
