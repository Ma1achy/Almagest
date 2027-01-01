import type { RockOutline } from '../../../../../../src/makers/land/terrain/rock-look/solid';

/** A flat outline: its distance at one place, and the way it grows. */
export const plane = (at: readonly number[], distanceM: number, grad: readonly number[]): RockOutline =>
  p => distanceM + grad.reduce((sum, g, k) => sum + g * (p[k]! - at[k]!), 0);
