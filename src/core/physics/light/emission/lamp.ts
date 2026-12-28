import type { Vector3 } from '../../matter/types';

export interface Lamp { p: Vector3; r: number; i: Vector3; cone?: { to: Vector3; hot: number; edge: number }; line?: { um: number; watts: number }; casts?: true }
