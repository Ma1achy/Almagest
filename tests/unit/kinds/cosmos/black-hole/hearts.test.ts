import { nextTurn } from '../../../../../src/core/workers/turn';
import { readFileSync } from 'node:fs';
import { hottest, makeTables, useCore } from '../../../../../src/kinds/cosmos/black-hole';
import { expect, it } from 'vitest';
import holes from '../../../../../src/kinds/cosmos/black-hole/plug';
import ages from '../../../../../src/session/ages/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { addressRow, keyOf, NOW, openCatalogue, placeOf } from '../../../../../src/universe/catalogue';
import { placeParts } from '../../../../../src/universe/address/place-key';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

it('follows twenty catalogue hearts from formation and revisits a bright quasar after it fades', async () => {
  const universe = { seed: 1, how: NONE };
  const sky = openCatalogue(universe);
  const rows = sky.around(placeOf([0, 0, 0]), 22, NOW, 1e12);
  const take = facesFor([holes, ages], universe)(holes);
  const face = valueOf(await take('hole-records'));
  const addresses = new Set<string>();
  let peak = { address: '', cosmicGyr: 0, luminosityW: 0 };
  for (let i = 0; i < rows.count && addresses.size < 20; i++) {
    const host = addressRow(rows, i);
    if (host.path.length !== 1) continue;
    const galaxy = keyOf(host);
    const answer = await face.of({ address: galaxy, moment: 0n });
    expect(answer.ok ? null : answer.error).toBeNull();
    const hole = valueOf(answer).holes[0]!;
    const child = valueOf(placeParts(hole.address));
    expect(child.galaxy).toBe(galaxy);
    expect(child.star).toBeDefined();
    addresses.add(hole.address);
    const history = hole.history!;
    const now = history.at(-1)!;
    expect(history.length).toBeGreaterThan(1);
    expect(history[0]!.spin).toBe(0);
    expect([galaxy, history.find(row => !Number.isFinite(row.eddington + row.massSun + row.windKgS + row.jetPowerW))]).toEqual([galaxy, undefined]);
    expect(now.spin).toBeGreaterThan(0);
    expect(now.spin).toBeLessThan(1);
    expect(hole.disc).toMatchObject({ spin: now.spin, eddington: now.eddington, massSun: now.massSun, state: now.discState });
    expect(hole.ring!.progradeOrbitM).toBeLessThan(hole.ring!.retrogradeOrbitM);
    expect(hole.lobes!.energyJ).toBeGreaterThan(0);
    expect(hole.lobes!.lengthKpc).toBeGreaterThan(0);
    expect(now.windKgS).toBeGreaterThan(0);
    expect(history.every((row, j) => !j || row.cosmicGyr > history[j - 1]!.cosmicGyr)).toBe(true);
    if (now.eddington < .001) for (const row of history) {
      if (row.luminosityW > peak.luminosityW) peak = { address: hole.address, cosmicGyr: row.cosmicGyr, luminosityW: row.luminosityW };
    }
  }
  expect(addresses.size).toBe(20);
  expect(peak.address).toBe('10/24/-26/-27/0>0/3/1/0/0');
  expect(peak.cosmicGyr).toBeCloseTo(12.84);
  expect(peak.luminosityW).toBeGreaterThan(1e38);
  const past = valueOf(await face.of({ address: peak.address, moment: momentAtCosmicGyr(peak.cosmicGyr) })).holes[0]!;
  expect(past.history!.at(-1)!.luminosityW).toBe(peak.luminosityW);
  expect(past.eddingtonRatio).toBeGreaterThan(.02);
  const today = valueOf(await face.of({ address: peak.address, moment: 0n })).holes[0]!;
  expect(today.eddingtonRatio).toBeLessThan(.001);
  expect(today.lobes!.energyJ).toBeGreaterThan(past.lobes!.energyJ);
  const bytes = readFileSync(new URL('../../../../../src/kinds/cosmos/black-hole/hole-disc.wasm', import.meta.url));
  useCore(Uint8Array.from(bytes).buffer);
  const tables = valueOf(await makeTables(past.disc!));
  const rowsOfDisc = tables.rows();
  expect(hottest(rowsOfDisc)).toBeGreaterThan(0);
  expect(rowsOfDisc.every(Number.isFinite)).toBe(true);
  expect(tables.bands(null).every(Number.isFinite)).toBe(true);
  tables.free();
}, 120000);

it('leaves the thread to others while it reads the past of a nucleus', async () => {
  const face = valueOf(await facesFor([holes, ages], { seed: 1, how: NONE })(holes)('hole-records'));
  let turns = 0, reading = true;
  const others = (async () => { while (reading) { await nextTurn(); turns++; } })();
  const found = valueOf(await face.of({ address: '10/24/-26/-27/0', moment: 0n }));
  reading = false;
  await others;
  expect(found.holes[0]!.history!.length).toBeGreaterThan(600);
  expect(turns).toBeGreaterThan(20);
}, 30000);

it('refuses an invalid feeding sample instead of reporting zero spin', async () => {
  const universe = { seed: 1, how: NONE };
  const take = facesFor([ages], universe)(ages);
  const source = valueOf(await take('ages'));
  const asked = { address: '9/-7/7/-12/1', moment: 0n };
  const present = valueOf(await source.of(asked));
  const planted = { ...ages, gives: { ages: { open: async () => ({
    async of({ moment }: typeof asked) {
      const galaxy = present.galaxy!, record = galaxy.record!;
      return { ok: true as const, value: moment === 0n ? present : {
        ...present, galaxy: { ...galaxy, record: { ...record, galaxy: { ...record.galaxy, eddington: NaN } } },
      } };
    },
  }) } } };
  const face = valueOf(await facesFor([holes, planted], universe)(holes)('hole-records'));
  expect(await face.of(asked)).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'galaxy-evolution' } });
});

it('reuses fixed dates on rewind and rereads the affected galaxy when it changes', async () => {
  const universe = { seed: 1, how: NONE };
  const source = valueOf(await facesFor([ages], universe)(ages)('ages'));
  const address = '10/24/-26/-27/0';
  let queries = 0;
  const listeners = new Set<(places: readonly string[]) => void>();
  const tracked = { ...ages, gives: { ages: { open: async () => ({
    of(asked: Parameters<typeof source.of>[0]) { queries++; return source.of(asked); },
    moved(hear: (places: readonly string[]) => void) { listeners.add(hear); return () => listeners.delete(hear); },
  }) } } };
  const face = valueOf(await facesFor([holes, tracked], universe)(holes)('hole-records'));
  const ask = (gyr: number) => face.of({ address, moment: momentAtCosmicGyr(gyr) });
  const first = valueOf(await ask(.31));
  const total = queries;
  expect(total).toBeGreaterThan(1);
  for (const tell of listeners) tell(['9/-7/7/-12/1']);
  const earlier = valueOf(await ask(.27));
  expect(earlier.holes[0]!.history!.length).toBeLessThan(first.holes[0]!.history!.length);
  expect(valueOf(await ask(.31))).toEqual(first);
  expect(queries).toBe(total + 2);
  for (const tell of listeners) tell([first.holes[0]!.address]);
  expect(valueOf(await ask(.31))).toEqual(first);
  expect(queries).toBe(2 * total + 2);
}, 30000);
