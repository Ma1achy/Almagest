import { check } from '../../names/number';
import { digits, number, Packer, Unpacker } from '../../names/saving/pack';
import { fromStep, lawStep, lawValues } from '../../names/law-steps';
import { isUniverse, LAST_UNIVERSE } from '../../core/random/universe';
import { commonIn, KINDS, LAW_KEYS, setCommon, type Settings } from '../../universe/common';
import { STARTING, type Made } from './list';

type Choice = Pick<Made, 'seed' | 'start'> & Settings;
export const hasCode = (text: string) => /^un1-/i.test(text.trim());

export function universeCode(choice: Choice) {
  const how = commonIn(choice), pack = new Packer();
  pack.put(choice.seed, LAST_UNIVERSE + 1).put(STARTING.findIndex(([k]) => k === choice.start), STARTING.length);
  for (const k of KINDS) pack.put(Math.round(100 * how[k]), 101);
  for (const k of LAW_KEYS) pack.put(lawStep(k, how), lawValues(k));
  const code = digits(pack.top(0n));
  return `Un1-${code}-${check(code)}`;
}

export function readCode(text: string): Choice | null {
  const match = /^UN1-([A-Z0-9]{1,32})-([A-Z0-9])$/.exec(text.trim().toUpperCase());
  if (!match || check(match[1]!) !== match[2]) return null;
  const encoded = number(match[1]!);
  if (!encoded.ok) return null;
  const unpack = new Unpacker(encoded.value);
  const seed = unpack.get(LAST_UNIVERSE + 1), start = STARTING[unpack.get(STARTING.length)]![0];
  if (!isUniverse(seed)) return null;
  const settings: Settings = {}, choice: Choice = { seed, start };
  for (const k of KINDS) settings[k] = unpack.get(101) / 100;
  for (const k of LAW_KEYS) settings[k] = fromStep(k, unpack.get(lawValues(k)));
  setCommon(choice, settings);
  return universeCode(choice).toUpperCase() === match[0] ? choice : null;
}
