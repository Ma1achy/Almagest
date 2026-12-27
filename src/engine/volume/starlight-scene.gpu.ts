export interface StarlightBudget {
  bol: number[][]; compact: number[];

  heat: number[][]; compactHeat: number[][];

  glow: number[][]; compactGlow: number[][];

  regions: Map<number, { bol: number; heat: number }>;

  total: number;
}
export interface StarlightScene {
  glow: { kappa: number; heat: number; reach2: number }[];
  moments: GPUBuffer; bands: GPUTexture; eye: GPUTexture;
  uniform: GPUBuffer; budget: StarlightBudget; systems: number;

  stats: { ms: number; slices: number; longest: number };
  bandsBg?: GPUBindGroup; eyeBg?: GPUBindGroup;
  destroy(): void;
}
