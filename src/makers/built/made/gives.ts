import type { LaidScene } from '../../shared/laid/scene';
import type { Answer, Spot } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { BuildingSite, PlotFrame } from '../towns/buildings/gives';

export interface MachineHand {
  readonly breadthM: number;
  readonly gripM: number;
  readonly forceN: number;
  readonly reachM: number;
  readonly heightM: number;
  readonly massKg: number;
  readonly digits: number;
  readonly arms: number;
}

export interface MachineJob {
  readonly need: string;
  readonly design?: string;
  readonly hand: MachineHand;
  readonly gravityMS2: number;
  readonly densityKgM3: number;
  readonly flowMS: number;
  readonly craftLevel: 1 | 2 | 3;
  readonly materials: Readonly<Record<string, string>>;
  readonly built: Moment;
  readonly abandoned?: Moment;
  readonly state: 'new' | 'used' | 'broken' | 'mended' | 'left';
  readonly condition: number;
  readonly inputW: number;
  readonly usefulW: number;
}

export interface MachineBeat {
  readonly sound: string;
  readonly periodS: number;
  readonly frequencyHz: number;
  readonly durationS: number;
  readonly loudness: number;
  readonly cycleShare: number;
}

export interface Machine {
  readonly design: string;
  readonly seed: number;
  readonly massKg: number;
  readonly powerW: number;
  readonly wear: number;
  readonly variant: string;
  readonly workW: number;
  readonly heatW: number;
  readonly state: MachineJob['state'];
  readonly materials: Readonly<Record<string, string>>;
  readonly parts: Readonly<Record<string, readonly (readonly number[])[]>>;
  readonly sound: readonly MachineBeat[];
  readonly placement?: MachinePlacement;
  at(spot: Spot): Answer<LaidScene>;
}

export interface MachinePlacement extends BuildingSite {
  readonly frame: PlotFrame;
  readonly spanM: number;
}
export interface MachineSite { readonly address: PlaceKey; readonly job: MachineJob; readonly placement?: MachinePlacement }
export interface MachinePlace {
  readonly address: PlaceKey;
  readonly parent: PlaceKey;
  readonly use: 'mill' | 'workshop';
  readonly direction: Vec3;
  readonly heightM: number;
  readonly built: Moment;
  readonly networkW?: number;
  readonly flowM3S?: number;
  readonly why: string;
}

export interface MachineSites {
  one(address: PlaceKey): Answer<MachineSite>;
  near(spot: Spot, radiusM: number, most: number): Answer<readonly MachineSite[]>;
  locate?(address: PlaceKey): Answer<MachinePlace>;
  nearby?(spot: Spot, radiusM: number, most: number): Answer<readonly MachinePlace[]>;
}

export interface MachineFittings {
  machineFitting(site: MachinePlace): Answer<{ readonly job: MachineJob; readonly placement: MachinePlacement }>;
}

export interface Machines {
  near(spot: Spot, radiusM: number, most: number): Answer<readonly { readonly address: string; readonly machine: Machine }[]>;
  one(address: PlaceKey): Answer<Machine>;
  commission(job: MachineJob): Answer<Machine>;
}

declare module '../../../universe/address/faces' {
  interface Faces {
    readonly machines: Face<Machines>;
    readonly 'machine-sites': Face<MachineSites>;
  }
}
