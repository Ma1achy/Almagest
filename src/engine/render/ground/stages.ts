export const solidStages = ['columns', 'crags', 'blocks'] as const;
export type SolidStage = typeof solidStages[number];
// a page whose own programs are not ready is laid flat, so that its far shade too is worked out once a pixel
export type GroundStage = 'flat' | 'relief' | 'stones' | SolidStage;
