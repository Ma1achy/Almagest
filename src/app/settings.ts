import { failed, succeeded, type Result } from '../core/result';
import { commonIn, isLawInRange, KINDS, LAW_KEYS, lawBounds, type Common } from '../universe/common';

export interface NoSetting { readonly kind: 'no-setting'; readonly why: string }
export function howOf(text: string | null): Result<Common | undefined, NoSetting> {
  if (!text) return succeeded(undefined);
  const given = text.split(',').map(part => part.split('=')).map(([key = '', value]) => [key.trim(), Number(value)] as const);
  const own = new Set<string>([...KINDS, ...LAW_KEYS]), bad = given.find(([key, value]) => !Number.isFinite(value) || !own.has(key) && !key.includes('.'));
  if (bad) return failed({ kind: 'no-setting', why: `No setting ${bad[0]}. There are ${[...own].join(', ')} and SYSTEM.CAUSE of a plugged one` });
  const outside = given.find(([key, value]) => !isLawInRange(key, value));
  if (outside) {
    const bounds = lawBounds(outside[0]);
    return failed({ kind: 'no-setting', why: bounds ? `${outside[0]} must be between ${bounds.least} and ${bounds.most}` : `${outside[0]} is out of its range` });
  }
  return succeeded(commonIn({ ...Object.fromEntries(given.filter(([key]) => own.has(key))), systems: Object.fromEntries(given.filter(([key]) => !own.has(key))) }));
}

export function howText(how: Common): string {
  return [
    ...KINDS.flatMap(key => how[key] ? [[key, how[key]]] : []),
    ...LAW_KEYS.flatMap(key => how[key] === undefined ? [] : [[key, how[key]]]),
    ...Object.entries(how.systems ?? {}),
  ].map(([key, value]) => key + '=' + value).join(',');
}
