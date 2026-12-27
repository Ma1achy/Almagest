import type { V3 } from '../light/sunlight';

export const each = (f: (i: number) => number): V3 => [f(0), f(1), f(2)];
