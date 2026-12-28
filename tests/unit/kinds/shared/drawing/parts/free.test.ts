import { expect, it } from 'vitest';
import { WORLD_KINDS } from '../../../../../../src/kinds/shared/registry/world';
import { ordinaryJobs } from '../jobs';

it('no two kinds share an id', () => expect(new Set(WORLD_KINDS.map(k => k.id)).size).toBe(WORLD_KINDS.length));
ordinaryJobs('other');
