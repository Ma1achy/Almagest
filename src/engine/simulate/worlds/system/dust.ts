import type { Vector3 } from '../../../../core/physics/light/sunlight';

export interface SystemDust {
  star: string;

  level: number;

  pole: Vector3;

  centre?: Vector3;

  inner?: number; outer?: number;
}
