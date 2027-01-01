import { createHash } from 'node:crypto';

// source: OURS, ten digits are the same on every machine, where the last bit of a sine is not
const tenDigits = (_: string, v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Number(Math.abs(v) >= 1 ? v.toPrecision(10) : v.toFixed(10)) + 0 : v;
export const digest = (data: unknown): string => createHash('sha256').update(JSON.stringify(data, tenDigits)).digest('hex');
