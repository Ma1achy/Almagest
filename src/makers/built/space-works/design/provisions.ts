import type { Bearing } from '../../kit/parts';
import type { DriveKind } from './propulsion/drives';

export interface Provisions {
  readonly support: Bearing;
  readonly crew: number;
  readonly minimumRoomM3: number;
  readonly fixedWorkW?: number;
  readonly berths?: number;
  readonly deltaVMps?: number;
  readonly burnS: number;
  readonly heatShare: number;
  readonly preferredDrives: readonly DriveKind[];
  readonly preferBelowMps?: number;
  readonly staged: boolean;
  readonly checkHands?: boolean;
}

// source: space-works synthesis, habitat, berthing and propulsion estimates for authored bases.
export const resident: Provisions = {
  support: 'orbit', crew: 12, minimumRoomM3: 24, burnS: 7200, heatShare: 0,
  preferredDrives: ['solar-electric', 'storable-hypergolic'], staged: false,
};
export const remote: Provisions = { ...resident, crew: 0, minimumRoomM3: 6, fixedWorkW: 2400, berths: 0 };
export const travelling: Provisions = {
  ...resident, crew: 4, berths: 1, deltaVMps: 3400, burnS: 900, heatShare: 0.05, staged: true,
  preferBelowMps: 12000, preferredDrives: ['nuclear-thermal', 'methane-lox', 'kerosene-lox'],
};

// source: support tags in the authored base catalogue.
const bearings = new Map<string, Bearing>([
  ['moonbase', 'ground'], ['seabase', 'ground'], ['vault', 'ground'], ['raft', 'envelope'], ['track', 'rail'],
]);
export function provisionsFor(tags: readonly unknown[]): Provisions {
  for (const tag of tags) {
    const support = typeof tag === 'string' && bearings.get(tag);
    if (support) return { ...resident, support };
  }
  return resident;
}
