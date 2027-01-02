export const finite = Number.isFinite;
export const positive = value => finite(value) && value > 0;
export const count = value => Number.isSafeInteger(value) && value >= 0;
export const vector = value => Array.isArray(value) && value.length === 3 && value.every(finite);
export const ticks = value => typeof value === 'string' && /^-?\d+$/.test(value);
