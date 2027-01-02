import { expect, it } from 'vitest';
import { succeeded } from '../../../../src/core/result';
import { annulusAt, flat, stepOf } from '../../../../src/kinds/land/planet/maps/projection';
import type { WorldMap } from '../../../../src/kinds/land/planet/maps/record';
import { mapSheet } from '../../../../src/session/map/sheet';
import { parse } from '../../../../src/ui/verbs.mjs';
import { valueOf } from '../../names/value';
import { entries } from '../../../../src/search/field';
import { sampledMap } from '../../../../src/search/field/map';
import { discMaps } from '../../../../src/session/map/annulus';
import type { Take } from '../../../../src/universe/address/faces';
import { standIns } from '../../names/stand-in';

it('accepts a named surface field alongside the navigation map actions', () => {
  expect(parse(['map', 'height', '10/35/-9/-16/0>9/0/1/1/69>A1', '--ago', '0.115', '--over', 'wind']).args).toHaveLength(2);
  expect(parse(['maps']).name).toBe('maps');
  expect(parse(['map', 'view', 'web']).args).toEqual(['view', 'web']);
  expect(() => parse(['map', 'pick', 'web', '1'])).toThrow('Use map');
});

it('samples a registered globe field once and reads a pinned value at its full resolution', () => {
  const entry = entries('ground', 'globe', 'ground', 'one point', 'test surface');
  const field = entry('physics', 'test', 'Test', 'm', site => site.point.dir![2]);
  let reads = 0;
  const map = sampledMap(field, dir => { reads++; return dir[2]; })!;
  expect(reads).toBeLessThan(2000);
  const sampled = reads;
  expect(map.read([0, 0, 1])).toBeGreaterThan(0.99);
  flat(map, 120, 60);
  expect(reads).toBe(sampled);
  expect(map.says!([0, 0, 1])).toBe('1 m');
});

it('unrolls an axisymmetric ring with the outer edge at the top', () => {
  const bounds = { innerM: 100, outerM: 300, axisymmetric: true as const };
  const seen: number[] = [];
  const map: WorldMap = { id: 'ring', name: 'Ring', group: 'Body', unit: '', scale: { of: 'amount', low: 100, high: 300 },
    annulus: { ...bounds, read(radiusM) { seen.push(radiusM); return radiusM; } }, read: () => NaN };
  expect(annulusAt(0.25, 0.5, bounds)).toEqual({ angleRad: -Math.PI / 2, radiusM: 200 });
  const image = flat(map, 4, 2);
  expect(seen).toEqual([250, 150]);
  expect(image[0]).toBe(image[3]);
  expect(image[0]).not.toBe(image[4]);
});

it('reads an accretion disc temperature and height from the disc profile', async () => {
  const base = standIns({
    'disc-profile': [{ radiusM: 100, heightM: 10, temperatureK: 1000 }, { radiusM: 300, heightM: 20, temperatureK: 200 }],
  });
  const take: Take = face => {
    expect(face).toBe('disc-profile');
    return base(face);
  };
  const disc = valueOf(await discMaps(take, { address: '10/35/-9/-16/0', moment: 0n }));
  expect(disc.maps.map(map => map.annulus!.read(200, 0))).toEqual([600, 15]);
});

it('draws a constant field and labels the scale and queried point', async () => {
  const map: WorldMap = { id: 'pressure', name: 'Pressure', group: 'Air', unit: 'Pa', scale: { of: 'amount', low: 611, high: 611 }, read: () => 611 };
  expect(stepOf(map.scale, 611)).toBe(5);
  const sheet = valueOf(await mapSheet({ png: async (width, height, bytes) => {
    expect([width, height]).toEqual([960, 480]);
    expect(bytes[3]).toBe(255);
    expect(bytes.slice(0, 3)).not.toEqual(new Uint8Array(3));
    return succeeded('image-bytes');
  } }, map, { title: 'World <1>', pin: { latitudeDeg: 0, longitudeDeg: 0, label: '0°, 0° · 611 Pa' } }));
  expect(sheet.svg).toContain('World &lt;1&gt;');
  expect(sheet.svg).toContain('image-bytes');
  expect(sheet.svg).toContain('0°, 0° · 611 Pa');
  expect(sheet.svg.match(/611 Pa/g)).toHaveLength(4);
});
