import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { howOf } from '../../../src/app/settings';
import { UniverseChanges } from '../../../src/names/change/updates';
import { readSnapshot, writeSnapshot } from '../../../src/names/change/log';
import { BitWriter } from '../../../src/names/picture/bits';
import { LAYER } from '../../../src/names/place/description/format';
import { putLawValue } from '../../../src/names/place/fields';
import { makeGroundTile } from '../../../src/names/place/ground-tile';
import { fromLayers, fromText, layersOf, readPlace, toText, writePlace } from '../../../src/names/place/index';
import { WORLD } from '../../../src/names/place/description/text';
import { soundStar } from '../../../src/names/place/where';
import { readSystem } from '../../../src/session/star-systems/system';
import { check } from '../../../src/names/number';
import { ByteWriter, MAGIC } from '../../../src/names/saving/bytes';
import { digits, Packer } from '../../../src/names/saving/pack';
import { buildSave, openSave, packSave, readSaveHash, unpackSave } from '../../../src/names/saving/write';
import { readFile } from '../../../src/ui/universe/list';
import { checkStartIds, STARTS } from '../../../src/universe/starts';
import { readCode, universeCode, writeUniverseCode } from '../../../src/ui/universe/code';
import { HOME } from '../../../src/universe/address/home';
import { checkLawIds, commonIn, COSMIC_KEYS, COSMIC_LAWS, cosmicSystemKey, KINDS, LAW_IDS, LAW_KEYS, LAWS } from '../../../src/universe/common';
import { decodeLawDecimal, decodeLawValue, encodeLawDecimal, encodeLawValue, MAX_LAW_DECIMALS } from '../../../src/names/law-steps';
import { BORN } from '../../../src/universe/systems/stars/remnant';

const decoder = new TextDecoder('latin1');
const star = { seed: 101, at: [0.5, -0.25, 0.01] as [number, number, number], light: 1.2, age: 4.6, metals: 0, crowd: 3, dead: BORN[42]!, in: [2, 1, 2, 3, 4] as const };

function f64Bytes(value: number): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value);
  return bytes;
}

function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) { match = false; break; }
    if (match) return true;
  }
  return false;
}

function richFixtureData() {
  const store = new UniverseChanges({
    seed: 42,
    recipe: { imagined: 0.4, peoples: 0.2, planets: 1.5, began: 10, metals: -0.25, systems: { 'cosmos.hubbleOver100': 0.74, 'towns.rarity': 0.5 } },
  });
  store.clock = () => 9001n;
  store.set({ galaxy: HOME }, 'dust', 1.25);
  store.set({ galaxy: HOME, star, body: 'A1' }, 'name', 'Remnant Haven');
  const added = store.allocateBodyId('A', 'planet');
  store.add({ galaxy: HOME, star, body: added }, 'planet');
  store.takeAway({ galaxy: HOME, star, body: 'A2' });
  store.setGroundTile(makeGroundTile({ galaxy: HOME, star, body: 'A1', ground: { face: 0, level: 2, i: 1, j: 3 } }, [{ x: 4, y: 5, deltaM: 3.25 }], 16));
  const save = buildSave({
    changes: store,
    moment: 9001n,
    start: 'barred',
    name: 'Stable Sky',
    view: {
      scene: { galaxy: HOME },
      camera: { offset: [1.5, -2.5, 0.25], turn: [0, 0, 0, 1], fov: 45, mode: 'fly' },
    },
  });
  const undoStore = new UniverseChanges({ seed: 42 });
  undoStore.clock = () => 500n;
  undoStore.set({ galaxy: HOME }, 'dust', 1.2);
  undoStore.set({ galaxy: HOME, star, body: 'A1' }, 'name', 'First');
  undoStore.setGroundTile(makeGroundTile({ galaxy: HOME, star, body: 'A1', ground: { face: 0, level: 1, i: 0, j: 0 } }, [{ x: 1, y: 2, deltaM: -1.5 }], 8));
  undoStore.undo();
  const codeChoice = {
    seed: 42,
    start: 'cluster' as const,
    imagined: 0.4,
    planets: 1.5,
    metals: -0.25,
    systems: { 'cosmos.hubbleOver100': 0.74, 'cosmos.matterShare': 0.25, 'towns.rarity': 0.5 },
  };
  return { save, snapshot: undoStore.snapshot(), codeChoice };
}

describe('stable keys in saves, universe codes and picture layers', () => {
  it('checks uniqueness of law ids and start ids', () => {
    expect(() => checkLawIds(LAW_IDS)).not.toThrow();
    expect(() => checkStartIds(STARTS)).not.toThrow();
    expect(() => checkLawIds({ a: 1, b: 1 })).toThrow(/duplicates id 1/);
    expect(() => checkLawIds({ a: 0 })).toThrow(/invalid id/);
    expect(() => checkStartIds({ a: { id: 2 }, b: { id: 2 } })).toThrow(/duplicates id 2/);
  });

  it('writes start, laws and remnant mass without list-order indices in packed saves', () => {
    const deadMass = BORN[42]!;
    const store = new UniverseChanges({ seed: 42, recipe: { imagined: 0.4, planets: 1.5, began: 10 } });
    store.set({
      galaxy: HOME,
      star: { seed: 101, at: [0.5, -0.25, 0.01], light: 1.2, age: 4.6, metals: 0, crowd: 3, dead: deadMass },
      body: 'A1',
    }, 'name', 'Remnant Haven');
    const save = buildSave({ changes: store, moment: 100n, start: 'barred', name: 'Stable' });
    const packed = packSave(save);
    const latin = decoder.decode(packed);
    expect(latin).toContain('barred');
    expect(latin).toContain('imagined');
    expect(latin).toContain('planets');
    expect(latin).toContain('began');
    expect(containsBytes(packed, f64Bytes(deadMass))).toBe(true);
    expect(unpackSave(packed)).toEqual(save);
  });

  it('round-trips non-ASCII names and change values up to full length limits in packed saves', () => {
    const longName = '星'.repeat(40);
    const longValue = '海'.repeat(120);
    const store = new UniverseChanges({ seed: 7 });
    store.set({ galaxy: HOME, star, body: 'A1' }, 'name', longValue);
    const save = buildSave({ changes: store, moment: 1n, name: longName });
    expect(unpackSave(packSave(save))).toEqual(save);
  });

  it('encodes default universe codes sparsely and round-trips tagged laws by fixed id', () => {
    const plain = universeCode({ seed: 42, start: 'spiral' });
    expect(plain.length).toBeLessThanOrEqual(16);
    const rich = universeCode({ seed: 42, start: 'barred', planets: 1.5, metals: -0.25 });
    expect(rich.length).toBeGreaterThan(plain.length);
    expect(readCode(rich)).toEqual({ seed: 42, start: 'barred', planets: 1.5, metals: -0.25 });
  });

  it('encodes picture layer edits and remnant mass with stable ids and exact decimals', () => {
    const record = {
      world: WORLD,
      scene: { galaxy: HOME },
      system: { seed: 101, mass: 1, age: 4.6, metals: 0, light: 1, at: [0.5, -0.25, 0.01] as [number, number, number], star: true, crowd: 5, dead: BORN[42]! },
      moment: 0n,
      planets: 1.5,
      metals: -0.25,
      camera: { offset: [1, 2, 3] as [number, number, number], turn: [0, 0, 0, 1] as [number, number, number, number], fov: 40, mode: 'fly' as const },
    };
    const layers = layersOf(record);
    expect(layers.ok).toBe(true);
    if (!layers.ok) return;
    expect(layers.value.edits[0] === 0x7c && layers.value.edits[1] === 0).toBe(false);
    const back = fromLayers(layers.value)!;
    expect(back.missing).toEqual([]);
    expect(commonIn(back.record)).toEqual(commonIn(record));
    expect((back.record.system as { dead?: number }).dead).toBe(BORN[42]);
  });

  it('matches frozen bytes for one rich save, one universe code and one snapshot', () => {
    const FROZEN_SAVE = 'QUxNUwEEfwAAACrSjAEGYmFycmVkClN0YWJsZSBTa3kFBWJlZ2FuQCQAAAAAAAAIaW1hZ2luZWQ_2ZmZmZmZmgZtZXRhbHO_0AAAAAAAAAdwZW9wbGVzP8mZmZmZmZoHcGxhbmV0cz_4AAAAAAAAAhRjb3Ntb3MuaHViYmxlT3ZlcjEwMD_nrhR64UeuDHRvd25zLnJhcml0eT_gAAAAAAAAjAF7InNjZW5lIjp7ImdhbGF4eSI6eyJsZXZlbCI6MTAsImNlbGwiOlsyNzMsNDQ4LDI0N10sInBhdGgiOlswXX19LCJjYW1lcmEiOnsib2Zmc2V0IjpbMS41LC0yLjUsMC4yNV0sInR1cm4iOlswLDAsMCwxXSwiZm92Ijo0NSwibW9kZSI6ImZseSJ9fQEACqIEgAfuAwEAARACAgQGBAcEZHVzdANBIzEGcGxhbmV0AkExBG5hbWUNUmVtbmFudCBIYXZlbgJBMgQQANKMAQEAP_QAAAAAAABjAAAB0owBAwIjAAAD0owBAgQFgwAABtKMAQQBAAADAAIBA9KMAQUPERA_UGJN0vGp_AABVOQywypN5Q';
    const FROZEN_CODE = 'Un2-TJWC1XF5T6JWK1E8Q76VKQDXT0821J86HX21H211834M3F20B600001A-9';
    const FROZEN_SNAPSHOT = '{"v":1,"world":4,"items":[{"op":"set","address":{"galaxy":{"level":10,"cell":[273,448,247],"path":[0]}},"field":"dust","since":"500","order":1,"value":1.2},{"op":"set","address":{"galaxy":{"level":10,"cell":[273,448,247],"path":[0]},"star":{"in":[2,1,2,3,4]},"body":"A1"},"field":"name","since":"500","order":2,"value":"First"}],"undo":[{"id":"0.1","ops":[{"key":"10/273/448/247/0\\u001fdust","after":{"op":"set","address":{"galaxy":{"level":10,"cell":[273,448,247],"path":[0]}},"field":"dust","since":"500","order":1,"value":1.2}}]},{"id":"0.2","ops":[{"key":"10/273/448/247/0>2/1/2/3/4>A1\\u001fname","after":{"op":"set","address":{"galaxy":{"level":10,"cell":[273,448,247],"path":[0]},"star":{"in":[2,1,2,3,4]},"body":"A1"},"field":"name","since":"500","order":2,"value":"First"}}]}],"redo":[{"id":"0.3","ops":[{"key":"tile:10/273/448/247/0>2/1/2/3/4>A1\\u001f0/1/0/0","after":{"address":{"galaxy":{"level":10,"cell":[273,448,247],"path":[0]},"star":{"in":[2,1,2,3,4]},"body":"A1","ground":{"face":0,"level":1,"i":0,"j":0}},"data":"EQg_UGJN0vGp_AABEbcX","since":"500","order":3}}]}]}';

    const { save, snapshot, codeChoice } = richFixtureData();
    expect(toText(packSave(save))).toBe(FROZEN_SAVE);
    expect(openSave(fromText(FROZEN_SAVE)!)!.save).toEqual(save);
    expect(universeCode(codeChoice)).toBe(FROZEN_CODE);
    expect(readCode(FROZEN_CODE)).toEqual(codeChoice);
    expect(JSON.stringify(writeSnapshot(snapshot))).toBe(FROZEN_SNAPSHOT);
    expect(readSnapshot(JSON.parse(FROZEN_SNAPSHOT))!.snapshot).toEqual(snapshot);
  });

  it('round-trips every law at least, most, usual and an odd value between through code, packed save and picture layer without rounding or dropping', () => {
    const tenFour = encodeLawDecimal(10.1234);
    expect(tenFour).not.toBeNull();
    expect(decodeLawDecimal(tenFour!)).toBe(10.1234);
    const fivePlaces = encodeLawDecimal(0.12345);
    expect(fivePlaces).not.toBeNull();
    expect(decodeLawDecimal(fivePlaces!)).toBe(0.12345);
    expect(encodeLawDecimal(1 / 7)).toBeNull();
    const seventh = encodeLawValue(1 / 7);
    expect(seventh.ok).toBe(true);
    if (seventh.ok) expect(decodeLawValue(seventh.value)).toBe(1 / 7);
    expect(encodeLawValue(Number.NaN).ok).toBe(false);
    expect(encodeLawValue(Number.POSITIVE_INFINITY).ok).toBe(false);

    const basePlace = {
      world: WORLD,
      scene: { galaxy: HOME },
      moment: 0n,
      camera: { offset: [1, 2, 3] as [number, number, number], turn: [0, 0, 0, 1] as [number, number, number, number], fov: 40, mode: 'fly' as const },
    };

    for (const kind of KINDS) {
      for (const value of [0, 1, 0, 0.37]) {
        const expected = commonIn({ [kind]: value });
        const code = universeCode({ seed: 42, start: 'spiral', [kind]: value });
        expect(commonIn(readCode(code)!)).toEqual(expected);

        const store = new UniverseChanges({ seed: 42, recipe: { [kind]: value } });
        const unpacked = unpackSave(packSave(buildSave({ changes: store, moment: 0n })))!;
        expect(commonIn(unpacked)).toEqual(expected);

        const layers = layersOf({ ...basePlace, [kind]: value });
        expect(layers.ok).toBe(true);
        if (layers.ok) expect(commonIn(fromLayers(layers.value)!.record)).toEqual(expected);
      }
    }

    for (const key of LAW_KEYS) {
      const law = LAWS[key];
      const odd = key === 'began' ? 10.12345 : Number((law.least + (law.most - law.least) * 0.37123).toFixed(5));
      for (const value of [law.least, law.most, law.usual, odd]) {
        const want = value === law.usual ? undefined : value;
        const code = universeCode({ seed: 42, start: 'spiral', [key]: value });
        const fromCode = readCode(code);
        expect(fromCode, `${key}=${value} via code`).not.toBeNull();
        expect(fromCode![key], `${key}=${value} via code`).toBe(want);

        const store = new UniverseChanges({ seed: 42, recipe: { [key]: value } });
        const unpacked = unpackSave(packSave(buildSave({ changes: store, moment: 0n })))!;
        expect(unpacked[key], `${key}=${value} via packed save`).toBe(want);

        const layers = layersOf({ ...basePlace, [key]: value });
        expect(layers.ok, `${key}=${value} via layersOf`).toBe(true);
        if (layers.ok) expect(fromLayers(layers.value)!.record[key], `${key}=${value} via picture layer`).toBe(want);
      }
    }

    for (const key of COSMIC_KEYS) {
      const law = COSMIC_LAWS[key], systemKey = cosmicSystemKey(key);
      const odd = Number((law.least + (law.most - law.least) * 0.37123).toFixed(5));
      for (const value of [law.least, law.most, law.usual, odd]) {
        const want = value === law.usual ? undefined : value;
        const code = universeCode({ seed: 42, start: 'spiral', systems: { [systemKey]: value } });
        const fromCode = readCode(code);
        expect(fromCode, `${systemKey}=${value} via code`).not.toBeNull();
        expect(fromCode!.systems?.[systemKey], `${systemKey}=${value} via code`).toBe(want);

        const store = new UniverseChanges({ seed: 42, recipe: { systems: { [systemKey]: value } } });
        const unpacked = unpackSave(packSave(buildSave({ changes: store, moment: 0n })))!;
        expect(unpacked.systems?.[systemKey], `${systemKey}=${value} via packed save`).toBe(want);

        const layers = layersOf({ ...basePlace, systems: { [systemKey]: value } });
        expect(layers.ok, `${systemKey}=${value} via layersOf`).toBe(true);
        if (layers.ok) expect(fromLayers(layers.value)!.record.systems?.[systemKey], `${systemKey}=${value} via picture layer`).toBe(want);
      }
    }

    const nearUsual = COSMIC_LAWS.hubbleOver100.usual + 1e-10;
    expect(commonIn({ systems: { 'cosmos.hubbleOver100': nearUsual } }).systems?.['cosmos.hubbleOver100']).toBe(nearUsual);
    expect(readCode(universeCode({ seed: 42, start: 'spiral', systems: { 'cosmos.hubbleOver100': nearUsual } }))?.systems?.['cosmos.hubbleOver100']).toBe(nearUsual);
    const nearLayer = layersOf({ ...basePlace, systems: { 'cosmos.hubbleOver100': nearUsual } });
    expect(nearLayer.ok).toBe(true);
    if (nearLayer.ok) expect(fromLayers(nearLayer.value)!.record.systems?.['cosmos.hubbleOver100']).toBe(nearUsual);

    const customDead = 12.345;
    const customSys = { seed: 101, mass: 1, age: 4.6, metals: 0, light: 1, at: [0.5, -0.25, 0.01] as [number, number, number], star: true, crowd: 5, dead: customDead };
    expect(soundStar({ seed: 101, at: [0.5, -0.25, 0.01], light: 1, age: 4.6, metals: 0, crowd: 5, dead: customDead })).toBe(true);
    expect(readSystem(customSys)?.dead).toBe(customDead);
    const customPlace = writePlace({ ...basePlace, system: customSys }, 'whole');
    expect(customPlace.ok).toBe(true);
    if (customPlace.ok) expect((readPlace(customPlace.value)!.record.system as { dead?: number }).dead).toBe(customDead);

    expect(layersOf({ ...basePlace, planets: Number.NaN })).toMatchObject({ ok: false });
    expect(layersOf({ ...basePlace, began: Number.POSITIVE_INFINITY })).toMatchObject({ ok: false });
    expect(layersOf({ ...basePlace, planets: 99 })).toMatchObject({ ok: false });
    expect(readCode(universeCode({ seed: 42, start: 'spiral', planets: 1 / 7 }))?.planets).toBe(1 / 7);
    const floatLayer = layersOf({ ...basePlace, planets: 1 / 7 });
    expect(floatLayer.ok).toBe(true);
    if (floatLayer.ok) expect(fromLayers(floatLayer.value)!.record.planets).toBe(1 / 7);
    expect(layersOf({
      ...basePlace,
      planets: 1 / 7,
      wet: 1 / 7,
      metals: -1 / 7,
      began: 10 + 1 / 7,
      mergers: 1 / 7,
      gas: 1 / 3 + 0.5,
      cooling: 1 / 7 + 0.5,
      giants: 1 / 7,
      multiples: 1 / 7,
    })).toMatchObject({ ok: false, error: { kind: 'place' } });
    expect(writeUniverseCode({ seed: 0, start: 'spiral' })).toMatchObject({ ok: false, error: { kind: 'code' } });
    expect(writeUniverseCode({ seed: 42, start: 'spiral', planets: Number.NaN })).toMatchObject({ ok: false, error: { kind: 'code' } });
    expect(writeUniverseCode({ seed: 42, start: 'spiral', planets: 99 })).toMatchObject({ ok: false, error: { kind: 'code' } });
  });

  it('keeps the starts record in src/universe with no copy in saving and no session import from names/saving', () => {
    expect(existsSync('src/universe/starts.ts')).toBe(true);
    const savingDir = 'src/names/saving';
    for (const file of readdirSync(savingDir).filter(name => name.endsWith('.ts'))) {
      const source = readFileSync(join(savingDir, file), 'utf8');
      expect(source, `${file} must not import from session`).not.toMatch(/from\s+['"][^'"]*session\//);
    }
    expect(readFileSync('src/names/saving/write.ts', 'utf8')).not.toMatch(/const\s+STARTS\b/);
    const sessionStart = readFileSync('src/session/galaxy/start.ts', 'utf8');
    expect(sessionStart).toMatch(/from\s+['"]\.\.\/\.\.\/universe\/starts['"]/);
    expect(sessionStart).not.toMatch(/export\s+const\s+STARTS\s*=/);
  });

  it('catches out-of-range law values from JSON files, packed #save= links, universe codes, picture layers and ?how= links', () => {
    for (const bad of [{ planets: 99 }, { began: 0.5 }, { imagined: 1.5 }, { systems: { 'cosmos.hubbleOver100': 5 } }]) {
      const json = JSON.stringify({ almagest: 'universe', version: 1, world: WORLD, seed: 42, moment: '0', ...bad });
      expect(openSave(json), `JSON ${JSON.stringify(bad)}`).toBeNull();
      expect(readFile(json), `readFile ${JSON.stringify(bad)}`).toEqual({ ok: false, error: { kind: 'damaged file' } });
    }

    const packBad = (kind: 'common' | 'system', key: string, value: number) => {
      const w = new ByteWriter();
      for (const b of MAGIC) w.u8(b);
      w.u8(1); w.u8(WORLD); w.u8(kind === 'common' ? 4 : 1 << 6); w.u32(42); w.bigvarint(0n);
      if (kind === 'common') { w.u8(1); w.str(key); w.f64(value); }
      else { w.varint(1); w.str(key); w.f64(value); }
      return w.finish();
    };
    const badBinLaw = packBad('common', 'planets', 99);
    const badBinCosmic = packBad('system', 'cosmos.hubbleOver100', 5);
    expect(unpackSave(badBinLaw)).toBeNull();
    expect(readSaveHash(`#save=${toText(badBinLaw)}`)).toBeNull();
    expect(unpackSave(badBinCosmic)).toBeNull();
    expect(readSaveHash(`#save=${toText(badBinCosmic)}`)).toBeNull();

    const p = new Packer();
    p.put(42, 2 ** 31).vary(0, 8).vary(1, 4).vary(LAW_IDS.planets, 32).put(0, 2).put(0, 2).put(0, MAX_LAW_DECIMALS + 1).vary(99, 16);
    const badCodeDigits = digits(p.top(0n));
    expect(readCode(`Un1-${badCodeDigits}-${check(badCodeDigits)}`)).toBeNull();

    const p2 = new Packer();
    p2.put(42, 2 ** 31).vary(0, 8).vary(0, 4).vary(1, 4).vary(LAW_IDS.hubbleOver100, 32).put(0, 2).put(0, 2).put(0, MAX_LAW_DECIMALS + 1).vary(5, 16).vary(0, 4);
    const badUn2Digits = digits(p2.top(0n));
    expect(readCode(`Un2-${badUn2Digits}-${check(badUn2Digits)}`)).toBeNull();

    const validLayers = layersOf({
      world: WORLD,
      scene: { galaxy: HOME },
      moment: 0n,
      planets: 1.5,
      camera: { offset: [1, 2, 3], turn: [0, 0, 0, 1], fov: 40, mode: 'fly' },
    });
    expect(validLayers.ok).toBe(true);
    if (validLayers.ok) {
      const badEdits = new BitWriter();
      badEdits.put(1, 5).put(LAW_IDS.planets, 8);
      expect(putLawValue(badEdits, 99).ok).toBe(true);
      const decoded = fromLayers({ ...validLayers.value, edits: badEdits.bytes(LAYER.edits) })!;
      expect(decoded.missing).toContain('common');
      expect(decoded.record.planets).toBeUndefined();
    }

    expect(howOf('planets=99')).toMatchObject({ ok: false, error: { kind: 'no-setting' } });
    expect(howOf('imagined=2')).toMatchObject({ ok: false, error: { kind: 'no-setting' } });
    expect(howOf('cosmos.hubbleOver100=5')).toMatchObject({ ok: false, error: { kind: 'no-setting' } });
  });
});
