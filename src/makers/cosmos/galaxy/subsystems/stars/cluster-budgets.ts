export const C_ASSOCIATION = 0.5, C_YOUNG = 1.0, C_GLOBULAR = 1.5;

export interface StarClusterBudgets {
  nAgnMax: number;
  agnLum1e6LsunR: number;
  agnStrength: number;
  nGcMax: number;
  gcLum1e6LsunR: number;
  gcStrength: number;
  nObMax: number;
  obLum1e6LsunR: number;
  sfActivity: number;
  exactBudgetMode?: boolean;
}
