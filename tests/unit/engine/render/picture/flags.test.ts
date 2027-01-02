import { expect, it } from 'vitest';
import composeWgsl from '../../../../../src/engine/render/picture/compose.wgsl?raw';
import historyWgsl from '../../../../../src/engine/render/picture/history.wgsl?raw';
import radianceWgsl from '../../../../../src/engine/render/picture/radiance.wgsl?raw';
import resolveWgsl from '../../../../../src/engine/render/picture/resolve.wgsl?raw';

const bits = (code: string, start: string) => [...code.matchAll(new RegExp(`const (${start}\\w+)(?:: u32)? = (\\d+)u;`, 'g'))].map(([, name, value]) => [name!, Number(value)] as const);
const AGE_AND_ORDER = 0xffff7f00;

function apart(held: readonly (readonly [string, number])[]) {
  let taken = 0;
  for (const [name, bit] of held) {
    expect(taken & bit, name).toBe(0);
    taken |= bit;
  }
  return taken;
}

it('gives every mark of a ray its own bit', () => {
  const marks = [...bits(radianceWgsl, 'FLAG_'), ...bits(composeWgsl, 'FLAG_')];
  expect(marks.length).toBeGreaterThan(6);
  apart(marks);
});

it('keeps the marks, the layers, the age and the order of the history apart', () => {
  const counted = /const FLAGS_COUNTED: u32 = ([^;]+);/.exec(radianceWgsl)![1]!.split(' | ');
  expect(counted.length).toBeGreaterThan(1);
  expect(resolveWgsl).toContain('pixel.flags & ~FLAGS_COUNTED');
  const kept = bits(radianceWgsl, 'FLAG_').filter(([name]) => !counted.includes(name));
  expect(apart([...kept, ...bits(historyWgsl, 'LAYER_')]) & AGE_AND_ORDER).toBe(0);
});
