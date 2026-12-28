import type { Vector3 } from '../../../../core/physics/matter/types';

type Light = [number, number, number];
export interface Skin { n: Vector3; rough: number; sent: Light; front: number; mirror: Light; open: number; warm: Light; clear: number; through: Light }
