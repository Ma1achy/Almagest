import type { V3 } from '../../../../core/light/sunlight';

export interface SkyReader { code: string; bindings: () => GPUBindingResource[]; stamp: () => string | number; ask: (who: string, directions: V3[], radians: number) => void }
export const SKY_FROM = 14;
