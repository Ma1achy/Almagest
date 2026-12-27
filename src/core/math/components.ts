import type { Vector3 } from '../light/sunlight';

export const each = (f: (i: number) => number): Vector3 => [f(0), f(1), f(2)];
