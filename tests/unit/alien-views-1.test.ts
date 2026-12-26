import { expect, it } from 'vitest';
import { differs, heldAgainstMakers } from './alien-views';

it('sees a view that is another', () => { const v = { eye: [0, 0.4045084971874736], of: 'a' }; expect(differs(v, { eye: [0, 0.40450849718747367], of: 'a' })).toEqual([]); expect(differs(v, { eye: [0, 0.4045085], of: 'a' })).toHaveLength(1); expect(differs(v, { eye: [0], of: 'b' })).toHaveLength(2); });

heldAgainstMakers(0);
