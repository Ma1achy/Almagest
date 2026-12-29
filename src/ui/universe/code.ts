import { check } from '../../names/number';
import { digits, number, Packer, Unpacker } from '../../names/saving/pack';
import { fromStep, lawStep, lawValues } from '../../names/law-steps';
import { isUniverse, LAST_UNIVERSE } from '../../core/random/universe';
import { commonIn, COSMIC_KEYS, COSMIC_LAWS, cosmicSystemKey, KINDS, LAW_KEYS, onStep, setCommon, type Common, type CosmicKey, type Settings } from '../../universe/common';
import { STARTING, type Made } from './list';

type Choice = Pick<Made, 'seed' | 'start'> & Settings;
const encoder = new TextEncoder(), decoder = new TextDecoder();
const MAX_EXTRAS = 32, MAX_ENTRY_BYTES = 128;

export const hasCode = (text: string) => /^un[12]-/i.test(text.trim());

const cosmicValues = (key: CosmicKey) => Math.round((COSMIC_LAWS[key].most - COSMIC_LAWS[key].least) / COSMIC_LAWS[key].step) + 2;

function cosmicSteps(how: Common) {
  const stepped = new Map<CosmicKey, number>();
  const extras: [string, number][] = [];
  const cosmicKeys = new Map<string, CosmicKey>(COSMIC_KEYS.map(key => [cosmicSystemKey(key), key]));
  for (const [key, value] of Object.entries(how.systems ?? {})) {
    const cosmic = cosmicKeys.get(key);
    if (cosmic) {
      const law = COSMIC_LAWS[cosmic];
      if (Math.abs(onStep(law, value) - value) < 1e-6) {
        stepped.set(cosmic, 1 + Math.round((value - law.least) / law.step));
        continue;
      }
    }
    extras.push([key, value]);
  }
  return { stepped, extras };
}

export function universeCode(choice: Choice) {
  const how = commonIn(choice), pack = new Packer();
  pack.put(choice.seed, LAST_UNIVERSE + 1).put(STARTING.findIndex(([k]) => k === choice.start), STARTING.length);
  for (const k of KINDS) pack.put(Math.round(100 * how[k]), 101);
  for (const k of LAW_KEYS) pack.put(lawStep(k, how), lawValues(k));
  if (!how.systems) {
    const code = digits(pack.top(0n));
    return `Un1-${code}-${check(code)}`;
  }
  const { stepped, extras } = cosmicSteps(how);
  for (const k of COSMIC_KEYS) pack.put(stepped.get(k) ?? 0, cosmicValues(k));
  pack.vary(extras.length, 4);
  for (const [key, value] of extras) {
    const bytes = encoder.encode(`${key}=${value}`);
    pack.vary(bytes.length, 16);
    for (const byte of bytes) pack.put(byte, 256);
  }
  const code = digits(pack.top(0n));
  return `Un2-${code}-${check(code)}`;
}

export function readCode(text: string): Choice | null {
  const match = /^UN([12])-([A-Z0-9]{1,256})-([A-Z0-9])$/.exec(text.trim().toUpperCase());
  if (!match || check(match[2]!) !== match[3]) return null;
  if (match[1] === '1' && match[2]!.length > 32) return null;
  const encoded = number(match[2]!);
  if (!encoded.ok) return null;
  const unpack = new Unpacker(encoded.value);
  const seed = unpack.get(LAST_UNIVERSE + 1), startIndex = unpack.get(STARTING.length);
  if (!isUniverse(seed) || !STARTING[startIndex]) return null;
  const start = STARTING[startIndex]![0];
  const settings: Settings = {}, choice: Choice = { seed, start };
  for (const k of KINDS) settings[k] = unpack.get(101) / 100;
  for (const k of LAW_KEYS) settings[k] = fromStep(k, unpack.get(lawValues(k)));
  if (match[1] === '2') {
    const systems: Record<string, number> = {};
    for (const k of COSMIC_KEYS) {
      const step = unpack.get(cosmicValues(k));
      if (step > 0) {
        const law = COSMIC_LAWS[k];
        systems[cosmicSystemKey(k)] = onStep(law, law.least + (step - 1) * law.step);
      }
    }
    const extraCount = unpack.vary(4);
    if (!extraCount.ok || extraCount.value > MAX_EXTRAS) return null;
    for (let i = 0; i < extraCount.value; i++) {
      const len = unpack.vary(16);
      if (!len.ok || len.value < 3 || len.value > MAX_ENTRY_BYTES) return null;
      const bytes = new Uint8Array(len.value);
      for (let j = 0; j < len.value; j++) bytes[j] = unpack.get(256);
      const entry = decoder.decode(bytes);
      const eq = entry.indexOf('=');
      if (eq < 1) return null;
      const key = entry.slice(0, eq), value = Number(entry.slice(eq + 1));
      if (!key.includes('.') || !Number.isFinite(value)) return null;
      systems[key] = value;
    }
    if (Object.keys(systems).length) settings.systems = systems;
  }
  setCommon(choice, settings);
  return universeCode(choice).toUpperCase() === match[0] ? choice : null;
}
