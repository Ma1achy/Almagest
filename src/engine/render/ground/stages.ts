export const solidStages = ['columns', 'crags', 'blocks'] as const;
export type SolidStage = typeof solidStages[number];
export type GroundStage = 'flat' | 'distant' | 'relief' | 'stones' | SolidStage;
