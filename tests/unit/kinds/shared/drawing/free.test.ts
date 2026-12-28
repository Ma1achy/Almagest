import { expect, it } from 'vitest';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { freeTests } from './free';

it('no two kinds share an id', () => expect(new Set(WORLD_KINDS.map(k => k.id)).size).toBe(WORLD_KINDS.length));
freeTests(WORLD_KINDS, false);
