import type { Vector3 } from '../../../core/physics/light/sunlight';

export interface Curtains {
  seed: number;
  minutes: number;
  near: number;
  size?: number;
  centre?: readonly [number, number];
  far?: readonly [number, number, number, number, number];
  expose?: number;
  ages?: readonly number[];
  crowded?: boolean;
  even?: readonly [number, number, number, number];
  at: readonly [number, number];
  t: number;
  below?: number;
}

export type CurtainName = 'breakup' | 'quiet' | 'corona' | 'ribbon' | 'plane' | 'orbit' | 'snow';

export interface Globe {
  which: number;
  radiusKm: number;
  star: Vector3;
  cam: Vector3;
  look: Vector3;
  fov: number;
  sends: 'air' | 'hydrogen' | 'carbon dioxide';
  z: readonly [number, number];
  peak?: number;
  fades?: readonly [number, number];
  back: number;
  thick: number;
}

export type GlobeName = 'earth' | 'flare' | 'jupiter' | 'uranus-north' | 'uranus-south' | 'mars';

export interface CurtainsOver {
  show: CurtainName;
  place: readonly [face: number, u: number, v: number];
  east: number;
}

export interface Own {
  g: number[];
  h: number[];
  seed: number;
  colat: number;
  width: number;
  flux: number;
  energy: number;
  noon: number;
  broad: number;
  stormS: number;
}

export type OwnGlobe = Globe & { own: Own };
export type AuroraOver = CurtainsOver | { globe: GlobeName | OwnGlobe };
