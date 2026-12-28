import { woodland } from '../../../../search/field/woodland';
import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { CLIMATE_ZONES } from '../../../../../../src/makers/land/terrain-processes/climate';
import { unit3 } from '../../../../../../src/makers/land/terrain-processes/climate/math';
import { steps } from '../../../../../../src/universe/time/clock';
import { periodOf } from '../../../../../../src/universe/systems/record';
import { CLIMATE_FIELD_IDS } from '../../../../../../src/session/world-fields/climate/fields';
import { fieldList } from '../../../../../../src/search/field/list.dev';
import { fieldPage } from '../../../../../../src/search/field/page';
import { fieldAnswer, fieldOf, readField } from '../../../../../../src/search/fields';
import { fieldSite } from '../../../../../../src/search/field/site';
import { hasSeasonalOrbit } from '../../../../../../src/makers/land/terrain-processes/climate/record';

describe('climate fields', () => {
  it('registers seasonal climate fields with units, ranges, legends, months, and dry-air worlds', () => {
    for (const id of CLIMATE_FIELD_IDS) {
      const f = fieldOf(id);
      expect(f.unit.length).toBeGreaterThan(0);
      expect(f.range).toBeTruthy();
      expect(fieldList.find(x => x.id === id)?.science).toBe('climate');
    }

    const host = woodland();
    expect(hasSeasonalOrbit(host.planet()!.sky!)).toBe(true);
    const dir = unit3([0.6, 0.2, 0.77]);
    const year = periodOf(host.system()!, host.body()!.id);
    const read = (turn: number, id: string) => valueOf(fieldAnswer(host.source.host({ ...host.address, ticks: String(steps(turn * year)) }), id, { dir })).value;
    expect(read(0, 'planet.sunlight')).not.toBe(read(0.5, 'planet.sunlight'));
    expect(read(0, 'planet.warmestMonth')).toBeCloseTo(read(0.5, 'planet.warmestMonth') as number, 9);
    const months = Array.from({ length: 24 }, (_, k) => read(k / 24, 'planet.seasonRain') as number);
    expect(months.reduce((a, b) => a + b, 0) / 24 * 0.36525).toBeCloseTo(read(0, 'planet.rain') as number, 2);

    const zonePage = valueOf(fieldPage(host, 'planet.climateZone', { side: 5, face: 0 }));
    expect(zonePage.labels.length).toBeGreaterThan(0);
    expect(zonePage.key.length).toBe(zonePage.labels.length);
    for (const label of zonePage.labels) expect(CLIMATE_ZONES).toContain(label);

    const flowPage = valueOf(fieldPage(host, 'planet.riverFlow', { side: 5, face: 0 }));
    expect(flowPage.log).toBe(true);
    expect(flowPage.unit).toBe('m³/s');

    const airless = host.system()!.bodies.find(b => b.kind === 'planet' && b.air === 0 && b.make !== 'giant' && b.make !== 'neptune')
      ?? host.system()!.bodies.find(b => b.kind === 'dwarf');
    expect(airless).toBeDefined();
    if (airless) {
      const airlessHost = host.source.host({ ...host.address, body: airless.id });
      expect(readField(fieldOf('planet.seasonWarmth'), fieldSite(airlessHost, { dir }))).toBeNull();
    }
  }, 240000);
});
