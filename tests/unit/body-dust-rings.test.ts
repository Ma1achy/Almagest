// A system can have dust between its planets and rings round one: the trace holds both, each with bindings of its own.
import { expect, it } from 'vitest';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { withRings } from '../../src/photometric/body/ring';

it('puts dust and rings into one trace, and neither into the plain one', () => {
  const plain = bodyTraceCode(), both = withRings(bodyTraceCode(true));
  expect(plain).not.toMatch(/zodi|ring_depth|#dust/);
  const own = [...both.matchAll(/^@group\(0\) @binding\((\d+)\)/gm)].map(m => m[1]);
  expect(new Set(own).size).toBe(own.length);
  expect(both).toContain('var<storage, read> zodi'); expect(both).toContain('ring_depth');
});
