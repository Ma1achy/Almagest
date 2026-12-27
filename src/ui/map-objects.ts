import type { MapKind } from '../session/system-map';
import type { StarAt } from '../names/where';
import type { V3 } from './travel';

export interface Target { id: string; name: string; kind: string; mapKind: MapKind; sun: boolean; distance: number; at: [number, number] | null }
export interface MapStar { star: StarAt; at: V3; foot: V3; far: number; name: string }
