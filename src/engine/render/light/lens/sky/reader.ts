import type { Vector3 } from '../../../../../core/physics/light/sunlight';

export interface SkyReader { code: string; bindings: () => GPUBindingResource[]; stamp: () => string | number; ask: (who: string, directions: Vector3[], radians: number) => void }
export const SKY_FROM = 14;
