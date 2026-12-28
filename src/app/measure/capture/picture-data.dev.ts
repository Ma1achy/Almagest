export interface Picture { width: number; height: number; data: Uint8ClampedArray | Uint8Array }
export interface EyeError { seen: number; strong: number }
export interface Difference {
  over2: number;
  p99: number; worst: number; at: [number, number];
  eye: EyeError;

  detail: [number | null, number | null];
  light: number | null;
}
export interface Flicker { rms: number; jumped: number }
export interface Ghost { share: number; worst: number; parts: number }
