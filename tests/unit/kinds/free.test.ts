// The free tests of all kinds, but for what takes seconds to make: that is in tests/unit/suite/kinds-slow.test.ts.
import { expect, it } from 'vitest';
import { KINDS } from '../../../src/kinds/index';
import { freeTests } from './free';

it('no two kinds share an id', () => expect(new Set(KINDS.map(k => k.id)).size).toBe(KINDS.length));
freeTests(KINDS, false);
