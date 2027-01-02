export interface ShotEye {
  readonly [name: string]: unknown;
  readonly distanceM?: number;
  readonly heightM?: number;
  readonly aimDeg?: readonly number[];
  readonly spotDeg?: readonly number[];
}

export function shotFlags(shot: { readonly date: number | string | null; readonly lensDeg: number | null; readonly eye: ShotEye },
  requested?: Readonly<Record<string, string>>): Record<string, string>;
