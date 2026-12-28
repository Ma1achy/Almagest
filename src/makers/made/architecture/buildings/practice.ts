// source: cloud/architecture 3d05d7467, cloud/buildings 18d744f11, cloud/settlements d2f53bc62
export interface Practice {
  readonly joints: 'fitted' | 'plumb' | 'sloping';
  readonly crownStone: boolean;
  readonly exposedLichen: boolean;
  readonly flatShutters: boolean;
  readonly fittedFrame: boolean;
  readonly hangingThatch: boolean;
  readonly brokenWalls: boolean;
  readonly localStreams: boolean;
  readonly fallenColumns: boolean;
  readonly throughArches: boolean;
  readonly wreckage: boolean;
  readonly ownerChoices: boolean;
  readonly courtHabit: number;
  readonly ageing: 'sheltered' | 'exposed';
}

export const STREET: Practice = {
  joints: 'fitted', crownStone: false, exposedLichen: false, flatShutters: false,
  fittedFrame: true, hangingThatch: false, brokenWalls: false, localStreams: false,
  fallenColumns: false, throughArches: false, wreckage: false, ownerChoices: false,
  courtHabit: 41, ageing: 'sheltered',
};

export const SETTLEMENT: Practice = {
  ...STREET, joints: 'sloping', crownStone: true, exposedLichen: true, flatShutters: true,
  fittedFrame: false, courtHabit: 44,
};

export const BUILDING: Practice = {
  ...SETTLEMENT, joints: 'plumb', hangingThatch: true, brokenWalls: true, localStreams: true,
  fallenColumns: true, throughArches: true, wreckage: true, ownerChoices: true, ageing: 'exposed',
};
