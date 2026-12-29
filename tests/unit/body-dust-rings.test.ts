// A system can have dust between its planets and rings round one: the trace holds both, each with bindings of its own.
import { expect, it } from 'vitest';
import { bodyTraceCode } from '../../src/photometric/body/pass';
import { ringPart } from '../../src/photometric/body/ring';
import { zodiacPart } from '../../src/photometric/body/zodiac';

it('puts dust and rings into one trace, and neither into the plain one', () => {
  const plain = bodyTraceCode(), both = bodyTraceCode([zodiacPart, ringPart]);
  expect(plain).not.toMatch(/zodi|ring_depth/);
  const own = [...both.matchAll(/^@group\(0\) @binding\((\d+)\)/gm)].map(m => m[1]);
  expect(new Set(own).size).toBe(own.length);
  expect(both).toContain('var<uniform> zodi'); expect(both).toContain('ring_depth');
  expect(both.indexOf('light += free * zodi_light')).toBeGreaterThan(both.indexOf(ringPart.at.end!.split('\n')[0]!));
});
