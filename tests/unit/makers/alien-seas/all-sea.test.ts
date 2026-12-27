import { expect, it } from 'vitest';
import { ALL_SEA, ALL_SEA_ANIMALS, PORTERS, allSeaScene, type AllSeaView } from '../../../../src/makers/alien-seas/all-sea';
import old from './all-sea.reference.json';
import { sameLife, type Told } from './sea-told';

/** Written by the old program (cloud/ocean-world 7fa49decd, `planet-ocean porter …` at its full size). */
it('knows the thirteen animals and the four porters of its family', () => { expect(ALL_SEA_ANIMALS.length).toBe(13); expect(PORTERS.length).toBe(4); expect(Object.keys(old).every(k => (ALL_SEA as readonly string[]).includes(k))).toBe(true); });
it.each(Object.entries(old as unknown as Record<string, Told>))('%s is as the old program set it out', (view, was) => sameLife(allSeaScene(view as AllSeaView).life, was), 600_000);
