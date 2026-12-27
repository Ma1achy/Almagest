import { describe, expect, it } from 'vitest';
import { livingPart } from '../../../src/kinds/planet/living/compose';
import { bodyTraceCode } from '../../../src/engine/body/pass';

describe('the trace of a living planet', () => {
  it('is a part of the one trace: without it no word of it is there', () => { expect(bodyTraceCode()).not.toContain('living'); expect(bodyTraceCode([livingPart]).split('let alive = life(')).toHaveLength(2); });
});
