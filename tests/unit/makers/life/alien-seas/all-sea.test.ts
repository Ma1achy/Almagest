import { expect, it } from 'vitest';
import { ALL_SEA, ALL_SEA_ANIMALS, PORTERS } from '../../../../../src/makers/life/alien-seas/all-sea';
import old from './all-sea.reference.json';

// source: cloud/ocean-world 7fa49decd
it('knows the thirteen animals and the four porters of its family', () => { expect(ALL_SEA_ANIMALS.length).toBe(13); expect(PORTERS.length).toBe(4); expect(Object.keys(old).every(k => (ALL_SEA as readonly string[]).includes(k))).toBe(true); });
