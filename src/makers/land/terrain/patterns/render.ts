import type { SwellTrain } from '../../waters/light/spectrum.ts';
import type { Mixture } from '../../../../core/physics/matter/substances/tables/mixtures';
import type { SkyKind, Water } from './light.ts';
import type { DeadTrees, SeaSky } from '../site.ts';
import type { Shape, Site as Place } from './tiles.ts';
export interface Cam { x: number; y: number;    up: number; over?: 'bed' | 'water';    yaw: number; pitch: number; fov: number }
export interface Land extends Shape {
  soils?: readonly Mixture[];
  R?: number; sky: SkyKind; sun: [number, number]; sunWm2?: number; cam: Cam; c0?: number; K?: number; exposure?: number;
    solid?(x: number, y: number, z: number, g: number, fp: number): number; tall?: number;
  water?: Water & { warmthK?: number;   flat?: number; level(x: number, y: number): number; wave?: number;    wind?: [number, number]; open?: OpenSea };
  steam?: Steam; deadTrees?: DeadTrees;
  W?: number; H?: number;   spp?: number;    path?(t: number): Cam;
    backdrop?(x: number, y: number, z: number, o: Float64Array): void; own?(q: Place, o: Float64Array): void;
}
export interface OpenSea { readonly windMS: readonly [x: number, y: number]; readonly fetchM: number; readonly chlorophyllMgM3: number; readonly swells: readonly SwellTrain[]; readonly sky: SeaSky }
export interface Steam { dens(x: number, y: number, z: number, fp: number): number;    x: number; y: number; half: number; z0: number; top: number; far: number; near?: number; steps?: number; fine?: number; wind?: [number, number]; n?: number }
export const BIG = 1e12;
