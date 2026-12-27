import type { V3 } from '../matter/types';

export interface Lamp { p: V3; r: number; i: V3; cone?: { to: V3; hot: number; edge: number }; line?: { um: number; watts: number }; casts?: true }
