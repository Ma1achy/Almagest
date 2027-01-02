export interface CameraStarfieldStats {
  baseStarCount: number;
  dynamicPrimCount: number;
  activeOctreeLevels: number;
  cachedCells: number;
  cellHits: number;
  cellMisses: number;
  pointsChanged?: boolean;
  unchangedPrefix?: number;
  weightsUnchanged?: boolean;
}
