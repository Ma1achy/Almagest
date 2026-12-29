import type { SurfaceLife } from '../../../built/kit/exposure';
import type { Fate } from './stuff';

// source: cloud/alien-technology 94dbad229 alien-technology/stuff.ts, authored surface changes.
export const surfaces: Record<Fate, SurfaceLife> = {
  rot: { spanYears: 60, tone: [-0.5, -0.45, -0.4], eat: 0.05, lossYears: 180 },
  horn: { spanYears: 1000, tone: [-0.45, -0.5, -0.5], eat: 0.05, lossYears: 30000 },
  light: { spanYears: 1000, tone: [0.4, 0.4, 0.4], eat: 0.1, lossYears: 1e5 },
  stone: { spanYears: 1000, tone: [-0.12, -0.14, -0.18], eat: 0.02, erosion: { afterYears: 1e5, extra: 0.05 } },
  glass: { spanYears: 1000, eat: 0.03, change: { afterYears: 300, to: 'crusted' } },
  copper: { spanYears: 1000, eat: 0.05, swell: 0.1, change: { afterYears: 40, to: 'verdigris' } },
  iron: { spanYears: 1000, eat: 0.14, swell: 0.55, change: { afterYears: 4, to: 'rust' } },
  chalk: { spanYears: 1000, eat: 0.06, tone: [-0.2, -0.24, -0.3] },
  gold: { spanYears: 1000 }, beyond: { spanYears: 1000 },
};
export const volatile: Record<string, SurfaceLife> = {
  ice: { ...surfaces.light, lossYears: 0.5 }, frost: { ...surfaces.light, lossYears: 0.5 },
  water: { ...surfaces.light, lossYears: 0.1 },
};
