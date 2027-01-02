import { describe, expect, it } from 'vitest';
import { cosmologyOf, today } from '../../../../src/core/physics/cosmology';
import { BareWorld } from '../../../../src/app/world';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { BareSession } from '../../../../src/session/index';
import { plugs } from '../../../../src/session/plug/cards';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { FieldSource } from '../../../../src/search/field/site';
import { askBare } from '../../../../src/ui/agent/serve.dev';
import { Digicam } from '../../../../src/ui/camera/digicam';
import { MenuPage } from '../../../../src/ui/page/menu';
import { hasCode, readCode, universeCode } from '../../../../src/ui/universe/code';
import { UniversePage } from '../../../../src/ui/universe/page';
import { commonIn, NONE, sameCosmology, sameSky } from '../../../../src/universe/common';
import { cosmologyIn } from '../../../../src/universe/cosmology';
import { sessionFor } from '../../engine/render/frame/session';

function setupPage(extraPlugs: readonly Plug[] = []) {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  const session = { obs: { universeSeed: 1 }, camera: { mode: 'orbit', azDeg: 0, inclDeg: 60, zoom: 1 }, clock: { now: 0n }, markDirty() {} } as never as BareSession;
  const world = new BareWorld(session, new URLSearchParams(), store, () => {});
  const m = new Digicam(world, { store, sound() {}, download() {}, openFile() {} }, () => 0);
  m.menu = new MenuPage(m);
  m.universe = new UniversePage(m, [...plugs, ...extraPlugs]);
  const row = (id: string) => m.rows().find(r => r.id === id)!;
  return { m, world, row };
}

describe('expansion goes through cosmologyOf and universe codes restore each universe', () => {
  it('compares two universes of one seed under different expansion and restores each from its code', () => {
    const seed = 42;
    const baseHow = NONE;
    const fastHow = commonIn({ systems: { 'cosmos.hubbleOver100': 0.74, 'cosmos.matterShare': 0.25, 'cosmos.rippleStrength': 0.7 } });
    expect(sameCosmology(baseHow, fastHow)).toBe(false);
    expect(sameSky(baseHow, fastHow)).toBe(false);

    const baseCosmos = cosmologyIn(baseHow);
    const fastCosmos = cosmologyIn(fastHow);
    const directFast = cosmologyOf({ ...today, hubbleOver100: 0.74, matterShare: 0.25, rippleStrength: 0.7 });
    expect(fastCosmos.ageGyr(0)).toBe(directFast.ageGyr(0));
    expect(fastCosmos.comovingMpc(1)).toBe(directFast.comovingMpc(1));
    expect(fastCosmos.ageGyr(0)).not.toBe(baseCosmos.ageGyr(0));
    expect(fastCosmos.haloesPerDexMpc3(12, 0)).not.toBe(baseCosmos.haloesPerDexMpc3(12, 0));

    const baseField = new FieldSource(seed, commonIn({ began: 4 }));
    const fastField = new FieldSource(seed, commonIn({ began: 4, systems: fastHow.systems }));
    expect(fastField.etaMpc).not.toBe(baseField.etaMpc);
    expect(fastField.growth).not.toBe(baseField.growth);

    const baseCode = universeCode({ seed, start: 'spiral', ...baseHow });
    const fastCode = universeCode({ seed, start: 'cluster', ...fastHow });
    expect(baseCode).toMatch(/^Un1-/);
    expect(fastCode).toMatch(/^Un2-/);
    expect(fastCode.length).toBeLessThanOrEqual(40);
    expect(hasCode(baseCode)).toBe(true);
    expect(hasCode(fastCode)).toBe(true);

    const backBase = readCode(baseCode);
    const backFast = readCode(fastCode);
    expect(backBase).toEqual({ seed, start: 'spiral' });
    expect(backFast).toEqual({ seed, start: 'cluster', systems: fastHow.systems });
    expect(readCode(fastCode.slice(0, -1) + (fastCode.endsWith('A') ? 'B' : 'A'))).toBeNull();
  });

  it('round-trips arbitrary system causes through universeCode and readCode', () => {
    const how = commonIn({ imagined: 0.25, planets: 1.5, systems: { 'cosmos.hubbleOver100': 0.72, 'towns.rarity': 0.5 } });
    const code = universeCode({ seed: 99, start: 'void', ...how });
    expect(code).toMatch(/^Un2-/);
    const back = readCode(code);
    expect(back).not.toBeNull();
    expect(commonIn(back!)).toEqual(how);
    expect(back!.seed).toBe(99);
    expect(back!.start).toBe('void');
  });
});

describe('New universe page opens locked rows and discovers settings from plugs', () => {
  it('opens Start in, Imagined life, Peoples and More, and lists plug settings dynamically', () => {
    const customPlug: Plug = {
      id: 'towns', name: 'Towns', ticket: 'test',
      causes: { rarity: { name: 'Towns', unit: 'share', usual: 0, least: 0, most: 1, step: 0.1 } },
    };
    const p = setupPage([customPlug]);
    p.m.menu!.begin();
    p.m.open('universe', {}, true);

    expect(p.row('start-in')).toMatchObject({ text: 'Spiral galaxy' });
    expect(p.row('start-in').held).toBeFalsy();
    expect(p.row('common-imagined')).toMatchObject({ text: 'Off' });
    expect(p.row('common-imagined').held).toBeFalsy();
    expect(p.row('common-peoples')).toMatchObject({ text: 'Off' });
    expect(p.row('common-peoples').held).toBeFalsy();
    expect(p.row('causes')).toMatchObject({ text: 'Like ours' });
    expect(p.row('causes').held).toBeFalsy();

    p.row('start-in').step!(1);
    expect(p.row('start-in').text).toBe('Barred galaxy');

    p.row('causes').run!();
    expect(p.m.page!.id).toBe('causes');
    const ageBefore = p.row('cosmos-age').text;
    expect(p.row('law-began')).toBeDefined();
    expect(p.row('law-planets')).toBeDefined();
    expect(p.row('cause-cosmos.hubbleOver100')).toBeDefined();
    expect(p.row('cause-towns.rarity')).toBeDefined();

    expect(p.row('cause-cosmos.hubbleOver100').type!('74')).toBe(true);
    expect(p.row('cosmos-age').text).not.toBe(ageBefore);

    expect(p.row('cause-towns.rarity').type!('40%')).toBe(true);
    expect(p.m.universe!.draft!.systems).toMatchObject({ 'cosmos.hubbleOver100': 0.74, 'towns.rarity': 0.4 });
  });

  it('restores expansion settings when a universe code is typed into Seed', () => {
    const p = setupPage();
    const how = commonIn({ systems: { 'cosmos.hubbleOver100': 0.74, 'cosmos.matterShare': 0.25 } });
    const code = universeCode({ seed: 777, start: 'void', ...how });
    p.m.menu!.begin();
    p.m.open('universe', {}, true);
    expect(p.row('universe-seed').type!(code)).toBe(true);
    expect(p.m.universe!.draft).toMatchObject({ seed: 777, start: 'void', systems: how.systems });
  });
});

describe('recipe face and recipe verb', () => {
  it('gives the recipe face through plugs', async () => {
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['recipe'] };
    const how = commonIn({ planets: 1.5, systems: { 'cosmos.hubbleOver100': 0.74 } });
    const opened = await facesFor([...plugs, reader], { seed: 42, how })(reader)('recipe');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const face = await opened.value.of({ address: 'home', moment: 0n });
    expect(face.ok).toBe(true);
    if (!face.ok) return;
    const byId = new Map(face.value.rows.map(r => [r.id, r]));
    expect(byId.get('planets')?.value).toBe(1.5);
    expect(byId.get('cosmos.hubbleOver100')?.value).toBe(0.74);
  });

  it('answers recipe show and recipe compare on the bare engine', async () => {
    const session = sessionFor(42, defaultCamera(1, 1));
    const noSteer: Parameters<typeof askBare>[2] = () => Promise.resolve(undefined);
    const shown = await askBare(session, ['recipe', 'show'], noSteer);
    expect(shown.value).toMatchObject({ seed: 42, ageGyr: expect.any(Number) });
    const compared = await askBare(session, ['recipe', 'compare', '42', '--change', 'cosmos.hubbleOver100=0.74,cosmos.matterShare=0.25'], noSteer);
    const pair = compared.value as { sameCosmology: boolean; base: { ageGyr: number }; other: { ageGyr: number } };
    expect(pair.sameCosmology).toBe(false);
    expect(pair.other.ageGyr).not.toBe(pair.base.ageGyr);
  });
});
