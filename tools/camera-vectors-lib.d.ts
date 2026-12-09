/** v21's own camera functions evaluated in this runtime (tools/camera-vectors-lib.js). */
export declare const CAMERA_VECTORS: {
  about: string;
  constants: { CAM: number; RMIN: number; RMAX: number; R_FG: number; scale: number };
  incE: [number, number][];
  basis: { n: number[]; e: number[][] }[];
  cases: {
    camera: { incl: number; az: number; pa: number; winding: number; zoom: number };
    incE: number;
    discM: number[];
    project: { p: number[]; xy: number[] }[];
    rotFwd: { p: number[]; v: number[] }[];
    rotInv: { v: number[]; p: number[] }[];
    view: { w: number[]; v: number[]; k: number; screen: number[] }[];
    orient: { n: number[]; size: number; spin: number; flat?: number; m: number[] }[];
    home: { incl: number; az: number; w: number; pa: number };
    scenePoint: { sx: number; sy: number; depth: number; xy: number[] }[];
    srcNow: { bx: number; by: number; D: number; xy: number[] }[];
  }[];
};
