import { afterEach, expect, it, vi } from 'vitest';
import { recordBuild, timedOn } from '../../../../src/core/runtime/build';

afterEach(() => { vi.unstubAllGlobals(); });

it('does not keep answers under an unknown or dirty build', () => {
  for (const dirty of [true, false, null]) {
    vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'build', dirty, commit: '123456789' });
    expect(recordBuild()).toBe(dirty === false ? '123456789' : '');
  }
  vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'development' });
  expect(recordBuild()).toBe('');
});

it('says on which page something was timed', () => {
  expect(timedOn()).toBe("developers' page");
  vi.stubGlobal('__ALMAGEST_BUILD_SOURCE__', { mode: 'build', dirty: false, commit: '123456789' });
  expect(timedOn()).toBe('built 1234567');
});
