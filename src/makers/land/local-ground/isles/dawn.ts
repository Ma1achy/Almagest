import { HOLM, isles, type Isle } from './index';

const EYE = [3000, -4500] as const, AZ = 117 * Math.PI / 180, EL = 9.5 * Math.PI / 180;
export const DAWN_VIEW = { eye: [0, 0, 42], to: [1000 * Math.cos(AZ), 1000 * Math.sin(AZ), 42 + 1000 * Math.tan(EL)], fovDeg: 32, sun: { heightDeg: 9, azimuthDeg: 28 } } as const;
export const dawnIsles = (): Isle[] => isles(HOLM, -6000, -6000, 6000, 6000, 12).map((i): Isle => ({ ...i, c: [i.c[0] - EYE[0], i.c[1] - EYE[1], i.c[2]] })).filter(i => { const d = Math.hypot(i.c[0], i.c[1]), a = Math.atan2(i.c[1], i.c[0]) - AZ; return d > i.R && 2 * i.R / d > 0.006 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.5 + i.R / d; });
