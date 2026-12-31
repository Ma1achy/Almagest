// source: light-parts.wgsl. The last three are told on a white card square to the light, for they are no light of their own
export const LIGHT_PARTS = {
  sun: { code: 1, leaving: '' },
  sky: { code: 2, leaving: '' },
  ground: { code: 3, leaving: '' },
  colour: { code: 4, leaving: 'leaving = (sample.skin.sent + sample.skin.mirror) * cardLight;' },
  'terrain shade': { code: 5, leaving: 'leaving = terrainOpen * cardLight;' },
  'thing shade': { code: 6, leaving: 'leaving = thingsOpen * cardLight;' },
} as const;
export type LightPart = keyof typeof LIGHT_PARTS;
