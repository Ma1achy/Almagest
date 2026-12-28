import { afterEach, expect, it, vi } from 'vitest';
import { recordBuild } from '../../../../src/core/runtime/build';

afterEach(() => { vi.unstubAllGlobals(); });

it('does not keep answers under an unknown or dirty build', () => {
  for (const dirty of [true, false, null]) {
    vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'build', dirty, commit: '123456789' });
    expect(recordBuild()).toBe(dirty === false ? '123456789' : '');
  }
  vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'development' });
  expect(recordBuild()).toBe('');
});
