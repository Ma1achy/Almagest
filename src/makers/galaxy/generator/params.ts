import { params as now } from '../physics/data/params';
export const params = Object.freeze({ ...now, epFraction: .03, epHeight: 1.44, msLimit: 1.7 });

// source: Reynolds (DIG height); Milky Way molecular gas
export const DIG_HEIGHT_KPC = 1, MOLECULAR_KMS = 5.5;
