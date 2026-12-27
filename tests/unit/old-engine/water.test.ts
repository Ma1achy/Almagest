import { expect, it } from 'vitest';
import airWgsl from '../../../src/engine/body/shaders/air.wgsl?raw';
import { KINDS } from '../../../src/kinds/index';
import { lightCode } from '../../../src/engine/surface/pipes';
import { livingPart } from '../../../src/kinds/planet/living/compose';
import { bodyTraceCode } from '../../../src/engine/body/pass';
import { WATER_ROWS } from '../../../src/kinds/planet/living/water';

it('air shader reserves the water table rows', () => {
  expect(Number(/water: array<vec4f, (\d+)>/.exec(airWgsl)![1])).toBe(WATER_ROWS);
});
it('an eye over the waves pays one comparison a ray', () => {
  const t = bodyTraceCode([livingPart]); expect(t).toMatch(/if \(living\.eye\.y > 0\.0 && deep_eye\(normalize\(eye\)\)\) \{ turns\[TURN_DEEP\] = true; dive = deep_dive\(/); expect(t.match(/deep_dive\(/g)!.length).toBe(2); expect(t.match(/deep_eye\(/g)!.length).toBe(2);
});
it('things ask the same table and march as the ground', () => { const l = lightCode(KINDS[0]!); for (const f of ['deep_way(', 'item_deep(', 'deep_on_level(']) expect(l.split(f).length).toBeGreaterThan(2); expect(l).toContain('if (item_wet(it.body, h))'); });
