import type { V3 } from '../../../core/light/sunlight';

export interface SystemDust {
  star: string;

  level: number;

  pole: V3;

  centre?: V3;

  inner?: number; outer?: number;
}
