import { broken, failed, succeeded, type Result } from '../../core/result';
import { check } from '../../names/number';
import { digits, number, Packer, Unpacker } from '../../names/saving/pack';
import { decodeLawDecimal, encodeLawValue, MAX_LAW_DECIMALS, type LawValue } from '../../names/law-steps';
import { isUniverse, LAST_UNIVERSE } from '../../core/random/universe';
import {
  commonIn, COSMIC_KEYS, cosmicKeyById, cosmicSystemKey, invalidLawIn, isLawInRange,
  kindById, KINDS, LAW_IDS, LAW_KEYS, lawKeyById, setCommon,
  type Common, type CosmicKey, type Settings,
} from '../../universe/common';
import { startById, STARTS } from '../../universe/starts';
import type { Made } from './list';

type Choice = Pick<Made, 'seed' | 'start'> & Settings;
export interface CodeFault {
  readonly kind: 'code';
  readonly message: string;
}

const encoder = new TextEncoder(), decoder = new TextDecoder();
const floatBuf = new ArrayBuffer(8), floatView = new DataView(floatBuf), floatBytes = new Uint8Array(floatBuf);
const MAX_EXTRAS = 32, MAX_ENTRY_BYTES = 128, MAX_LAWS = 64, MAX_UN1_DIGITS = 64, MAX_UN2_DIGITS = 256;

export const hasCode = (text: string) => /^un[12]-/i.test(text.trim());

function putLawEntries(pack: Packer, entries: readonly (readonly [number, LawValue])[]): void {
  pack.vary(entries.length, 4);
  for (const [id, encoded] of entries) {
    pack.vary(id, 32);
    if (encoded.kind === 'decimal') {
      pack.put(0, 2).put(encoded.negative ? 1 : 0, 2).put(encoded.decimals, MAX_LAW_DECIMALS + 1).vary(encoded.digits, 16);
    } else {
      pack.put(1, 2);
      floatView.setFloat64(0, encoded.value);
      for (const byte of floatBytes) pack.put(byte, 256);
    }
  }
}

function readLawEntries(unpack: Unpacker): [number, number][] | null {
  const count = unpack.vary(4);
  if (!count.ok || count.value > MAX_LAWS) return null;
  const entries: [number, number][] = [];
  let prevId = 0;
  for (let i = 0; i < count.value; i++) {
    const id = unpack.vary(32);
    if (!id.ok || id.value <= prevId) return null;
    prevId = id.value;
    const mode = unpack.get(2);
    if (mode === 0) {
      const negative = unpack.get(2) === 1;
      const decimals = unpack.get(MAX_LAW_DECIMALS + 1);
      const digitsValue = unpack.vary(16);
      if (!digitsValue.ok) return null;
      const value = decodeLawDecimal({ negative, decimals, digits: digitsValue.value });
      if (value === null) return null;
      entries.push([id.value, value]);
    } else {
      for (let j = 0; j < 8; j++) floatBytes[j] = unpack.get(256);
      const value = floatView.getFloat64(0);
      if (!Number.isFinite(value)) return null;
      entries.push([id.value, Object.is(value, -0) ? 0 : value]);
    }
  }
  return entries;
}

function baseEntriesOf(how: Common): Result<[number, LawValue][], CodeFault> {
  const entries: [number, LawValue][] = [];
  for (const key of KINDS) {
    if (!how[key]) continue;
    const encoded = encodeLawValue(how[key]);
    if (!encoded.ok) return failed({ kind: 'code', message: `Cannot encode ${key}` });
    entries.push([LAW_IDS[key], encoded.value]);
  }
  for (const key of LAW_KEYS) {
    const value = how[key];
    if (value === undefined) continue;
    const encoded = encodeLawValue(value);
    if (!encoded.ok) return failed({ kind: 'code', message: `Cannot encode ${key}` });
    entries.push([LAW_IDS[key], encoded.value]);
  }
  entries.sort(([a], [b]) => a - b);
  return succeeded(entries);
}

function systemEntriesOf(how: Common): Result<{ cosmic: [number, LawValue][]; extras: [string, number][] }, CodeFault> {
  const cosmic: [number, LawValue][] = [];
  const extras: [string, number][] = [];
  const cosmicKeys = new Map<string, CosmicKey>(COSMIC_KEYS.map(key => [cosmicSystemKey(key), key]));
  for (const [key, value] of Object.entries(how.systems ?? {})) {
    const cosmicKey = cosmicKeys.get(key);
    if (cosmicKey) {
      const encoded = encodeLawValue(value);
      if (!encoded.ok) return failed({ kind: 'code', message: `Cannot encode ${key}` });
      cosmic.push([LAW_IDS[cosmicKey], encoded.value]);
    } else {
      if (!key.includes('.') || !Number.isFinite(value)) return failed({ kind: 'code', message: `Cannot encode ${key}` });
      extras.push([key, value]);
    }
  }
  if (extras.length > MAX_EXTRAS) return failed({ kind: 'code', message: 'Too many system settings for a universe code' });
  cosmic.sort(([a], [b]) => a - b);
  extras.sort(([a], [b]) => a < b ? -1 : 1);
  return succeeded({ cosmic, extras });
}

export function writeUniverseCode(choice: Choice): Result<string, CodeFault> {
  if (!isUniverse(choice.seed)) return failed({ kind: 'code', message: 'Not a valid universe seed' });
  if (!Object.hasOwn(STARTS, choice.start)) return failed({ kind: 'code', message: 'Unknown starting galaxy' });
  const badLaw = invalidLawIn(choice);
  if (badLaw) return failed({ kind: 'code', message: `Law ${badLaw.key} is out of its range` });
  const how = commonIn(choice), pack = new Packer();
  pack.put(choice.seed, LAST_UNIVERSE + 1).vary(STARTS[choice.start].id, 8);
  const base = baseEntriesOf(how);
  if (!base.ok) return base;
  putLawEntries(pack, base.value);
  if (!how.systems) {
    const code = digits(pack.top(0n));
    if (code.length > MAX_UN1_DIGITS) return failed({ kind: 'code', message: 'Universe code is too long' });
    return succeeded(`Un1-${code}-${check(code)}`);
  }
  const systems = systemEntriesOf(how);
  if (!systems.ok) return systems;
  const { cosmic, extras } = systems.value;
  putLawEntries(pack, cosmic);
  pack.vary(extras.length, 4);
  for (const [key, value] of extras) {
    const bytes = encoder.encode(`${key}=${value}`);
    if (bytes.length < 3 || bytes.length > MAX_ENTRY_BYTES) {
      return failed({ kind: 'code', message: `System setting ${key} is too long for a universe code` });
    }
    pack.vary(bytes.length, 16);
    for (const byte of bytes) pack.put(byte, 256);
  }
  const code = digits(pack.top(0n));
  if (code.length > MAX_UN2_DIGITS) return failed({ kind: 'code', message: 'Universe code is too long' });
  return succeeded(`Un2-${code}-${check(code)}`);
}

export function universeCode(choice: Choice): string {
  const written = writeUniverseCode(choice);
  if (!written.ok) broken(written.error.message);
  return written.value;
}

export function readCode(text: string): Choice | null {
  const match = /^UN([12])-([A-Z0-9]{1,256})-([A-Z0-9])$/.exec(text.trim().toUpperCase());
  if (!match || check(match[2]!) !== match[3]) return null;
  if (match[1] === '1' && match[2]!.length > MAX_UN1_DIGITS) return null;
  const encoded = number(match[2]!);
  if (!encoded.ok) return null;
  const unpack = new Unpacker(encoded.value);
  const seed = unpack.get(LAST_UNIVERSE + 1), startId = unpack.vary(8);
  if (!isUniverse(seed) || !startId.ok) return null;
  const start = startById(startId.value);
  if (!start) return null;
  const baseEntries = readLawEntries(unpack);
  if (!baseEntries) return null;
  const settings: Settings = {}, choice: Choice = { seed, start };
  for (const [id, value] of baseEntries) {
    const kind = kindById(id), law = lawKeyById(id);
    if (kind) {
      if (!isLawInRange(kind, value)) return null;
      settings[kind] = value;
    } else if (law) {
      if (!isLawInRange(law, value)) return null;
      settings[law] = value;
    } else return null;
  }
  if (match[1] === '2') {
    const cosmicEntries = readLawEntries(unpack);
    if (!cosmicEntries) return null;
    const systems: Record<string, number> = {};
    for (const [id, value] of cosmicEntries) {
      const cosmic = cosmicKeyById(id);
      if (!cosmic) return null;
      const key = cosmicSystemKey(cosmic);
      if (!isLawInRange(key, value)) return null;
      systems[key] = value;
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
      if (!key.includes('.') || !isLawInRange(key, value)) return null;
      systems[key] = value;
    }
    if (Object.keys(systems).length) settings.systems = systems;
  }
  if (unpack.rest() !== 0n) return null;
  setCommon(choice, settings);
  const written = writeUniverseCode(choice);
  return written.ok && written.value.toUpperCase() === match[0] ? choice : null;
}
