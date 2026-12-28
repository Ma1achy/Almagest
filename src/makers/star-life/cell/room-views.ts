import type { Vec3 } from '../growth/surface-noise';
import { unitVec } from './ico';

export const CELL_M = 5e-6;

export interface Around {
  readonly sky: Vec3;
  readonly earth: Vec3;
  readonly star: number;
  readonly grain: number;
  readonly sun: Vec3;
  readonly halo: number;
  readonly lean: number;
  readonly thick: number;
  readonly haze: Vec3;
}

export interface RoomView {
  readonly eye: Vec3;
  readonly at: Vec3;
  readonly fov: number;
  readonly lens: number;
  readonly focus: number;
  readonly stops: number;
  readonly contrast: number;
  readonly white: number;
  readonly around: Around;
  readonly shape: number;
  readonly says: string;
  readonly unit: number;
  readonly middle: Vec3;
  readonly light: number;
}

export type RoomId =
  | 'four'
  | 'portrait'
  | 'two'
  | 'burst'
  | 'thousands'
  | 'feeding'
  | 'nitrogen-2'
  | 'nitrogen-60'
  | 'nitrogen-390'
  | 'swarm';

export type MeshRoomId = Exclude<RoomId, 'swarm'>;

export type RoomFault = {
  readonly kind: 'marched-swarm-has-no-cell-mesh';
  readonly room: 'swarm';
};

const OVER_STAR: Around = {
  sky: [2e-5, 2e-5, 2e-5],
  earth: [0, 0, 0],
  star: 1,
  grain: 0.35,
  sun: [0, 0, 1],
  halo: 0,
  lean: 0.7,
  thick: 0,
  haze: [1, 1, 1],
};

const IN_CLOUD: Around = {
  sky: [1.05, 0.93, 0.66],
  earth: [0.030, 0.021, 0.013],
  star: 0,
  grain: 0,
  sun: unitVec([0.45, 0.55, 0.75]),
  halo: 0.020,
  lean: 0.8,
  thick: 0.0015,
  haze: [0.999, 0.99, 0.96],
};

export const SICK = { 'nitrogen-2': 0, 'nitrogen-60': 0.5, 'nitrogen-390': 1 } as const;

const NITROGEN_VIEW: Omit<RoomView, 'around' | 'says' | 'unit' | 'middle' | 'light'> = {
  eye: [0, -15.5, 14.5],
  at: [0, 0, 0],
  fov: 32,
  lens: 0,
  focus: 21.22,
  stops: 2.6,
  contrast: 1.1,
  white: 1,
  shape: 0.8,
};

const ROOM_CAPTIONS: Readonly<Record<RoomId, string>> = {
  four: 'Four cells of Astrophage: starlight on black shells, their own heat at 8 µm, the line of their drives at 25.984 µm',
  portrait: 'A cell of Astrophage, 10 µm across: a black carbon shell over plasma, and the dish of its drive',
  two: 'A cell dividing: new leaves of carbon over the waist',
  burst: 'An old shell gives way; the plasma goes out',
  thousands: 'Astrophage over its star, thousands of cells',
  feeding: 'Taumoeba in a cloud: one shell in its cup, two dissolving inside',
  'nitrogen-2': 'Taumoeba in 0.002 bar of nitrogen: alive',
  'nitrogen-60': 'Taumoeba in 0.06 bar of nitrogen: half are alive after a day',
  'nitrogen-390': 'Taumoeba in 0.39 bar of nitrogen: dead after a day',
  swarm: 'Swarms of Astrophage in the upper cloud of the world they quarry',
};

const WHITE_INSIDE = 0.8918;

const ROOM_SPECS: Readonly<
  Record<RoomId, Omit<RoomView, 'around' | 'white' | 'shape' | 'says' | 'unit' | 'middle' | 'light'> & Partial<RoomView>>
> = {
  portrait: { eye: [-0.5, -7.6, 0.55], at: [0.42, 0, 0.12], fov: 33, lens: 0.10, focus: 6.9, stops: 1.75, contrast: 1.15 },
  four: {
    eye: [0, -9, 0.3], at: [0.05, 0, 0.1], fov: 32, lens: 0, focus: 9, stops: 1.75, contrast: 1.15,
    shape: 1, around: { ...OVER_STAR, grain: 0.3 },
  },
  two: { eye: [-0.2, -8.6, 0.75], at: [0.1, 0, 0.18], fov: 31, lens: 0.09, focus: 8.2, stops: 1.9, contrast: 1.15 },
  burst: { eye: [0.35, -9.6, 1.3], at: [0.35, 0, 0.32], fov: 37, lens: 0.08, focus: 8.9, stops: 1.9, contrast: 1.15 },
  thousands: { eye: [0, -10, 2.2], at: [1.5, 12, 1.6], fov: 52, lens: 0.07, focus: 15, stops: 2.5, contrast: 1.05 },
  feeding: { eye: [-0.6, -15.5, 14.5], at: [-0.5, 0, 0.1], fov: 50, lens: 0.20, focus: 22, stops: 2.8, contrast: 1.1, white: 1, around: IN_CLOUD },
  'nitrogen-2': { ...NITROGEN_VIEW, around: IN_CLOUD },
  'nitrogen-60': { ...NITROGEN_VIEW, around: IN_CLOUD },
  'nitrogen-390': { ...NITROGEN_VIEW, around: IN_CLOUD },
  swarm: {
    eye: [0, 0, 1.2],
    at: [3.2, 10, 1.9],
    fov: 62,
    lens: 0,
    focus: 10,
    stops: 1.55,
    contrast: 1.1,
    white: WHITE_INSIDE,
    around: { ...IN_CLOUD, sun: unitVec([5.2, 10, 3.1]) },
    unit: 1000,
    middle: [3.2, 10, 1.9],
    light: Math.PI / 3.4,
  },
};

function makeRoomView(id: RoomId): RoomView {
  const spec = ROOM_SPECS[id];
  return {
    white: 0.30,
    around: OVER_STAR,
    shape: 1.6,
    unit: CELL_M,
    middle: [0, 0, 0],
    light: 1,
    says: ROOM_CAPTIONS[id],
    ...spec,
  };
}

export const ROOMS: Readonly<Record<RoomId, RoomView>> = {
  four: makeRoomView('four'),
  portrait: makeRoomView('portrait'),
  two: makeRoomView('two'),
  burst: makeRoomView('burst'),
  thousands: makeRoomView('thousands'),
  feeding: makeRoomView('feeding'),
  'nitrogen-2': makeRoomView('nitrogen-2'),
  'nitrogen-60': makeRoomView('nitrogen-60'),
  'nitrogen-390': makeRoomView('nitrogen-390'),
  swarm: makeRoomView('swarm'),
};
