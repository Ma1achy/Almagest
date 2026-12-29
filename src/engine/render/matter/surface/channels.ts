export const surfaceChannels = [
  'base-colour', 'roughness', 'metal', 'clearness', 'glow', 'wetness', 'film', 'height',
  'shape-normal', 'relief-normal', 'normal-difference', 'small-shadows', 'hollows',
  'family', 'pattern', 'cause', 'surface-age', 'grain-size', 'grain-pixels', 'relief-roughness',
  'layer-1', 'layer-2', 'layer-3', 'layer-4', 'film-layer',
  'share-1', 'share-2', 'share-3', 'share-4',
  'direct-light', 'shine', 'scattering', 'shadow', 'grey-light', 'grey-material',
] as const;
export type SurfaceChannel = typeof surfaceChannels[number];
