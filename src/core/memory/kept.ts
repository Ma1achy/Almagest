const kept = new WeakSet<object>();

// source: a cold jump to a dry world on the chip (2 January 2027), the hand that had made its climate sent the arrays away with the answer and read its own copy on: 71 pages came back with heights that were no number, and the table of its air with them
export function keepHere<T>(value: T): T {
  if (typeof value !== 'object' || !value) return value;
  kept.add(value);
  if ('ok' in value && 'value' in value && typeof value.value === 'object' && value.value) kept.add(value.value);
  return value;
}
export const isKeptHere = (value: object) => kept.has(value);
