import type { Frame } from './coordinates';

export interface FlightFrames {
  scene: Frame;
  known: readonly Frame[];
  solid?: readonly { frame: Frame; ground: Frame; radius: number;   height?: (d: [number, number, number]) => number; levelM?: (d: [number, number, number]) => number; top?: number;   waits?: boolean }[];
  near?: readonly { frame: Frame; way: (p: [number, number, number]) => number; least: number }[];
}
