import { describe, expect, it } from 'vitest';
import { withCarried } from '../../../src/engine/volume/carried-wgsl';

describe('nothing where it is off', () => {
  it('says so when the march has lost the places it is put in', () => {
    expect(() => withCarried('fn main() {}', '')).toThrow(/lost the place/);
  });
});
