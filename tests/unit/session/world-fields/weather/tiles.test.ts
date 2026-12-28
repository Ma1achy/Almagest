import { describe, expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import {
  buildWeatherTile,
  explainWeatherAt,
  sampleWeatherTile,
  TILE_CHANNELS,
} from '../../../../../src/makers/land/weather';
import { fieldAnswer, fieldOf, readField } from '../../../../../src/search/fields';
import { fieldSite } from '../../../../../src/search/field/site';
import { steps } from '../../../../../src/universe/time/clock';
import { gridReads } from '../../../engine/render/volume/grid-reads';
import { EARTH, earthClimate } from '../../../kinds/land/weather/worlds';
import { valueOf } from '../../../names/value';
import { catalogueSample } from '../../../search/field/catalogue';

describe('world weather: multi-level tiles (globe, region, place), far-near agreement, and local queries', () => {
  it('agrees across globe, region, and place levels and reads four grid nodes per point', () => {
    const t = steps(210 * 86400 + 3600 * 15);
    const globeTile = buildWeatherTile(EARTH, earthClimate, { level: 'globe', cellsPerFace: 12 }, t);
    const regionTile = buildWeatherTile(EARTH, earthClimate, { level: 'region', face: 0, lodLevel: 2, tileX: 2, tileY: 2, cellsPerSide: 8 }, t);
    const placeTile = buildWeatherTile(EARTH, earthClimate, { level: 'place', face: 0, lodLevel: 6, tileX: 40, tileY: 40, cellsPerSide: 8 }, t);

    expect(globeTile.ok && regionTile.ok && placeTile.ok).toBe(true);
    if (!globeTile.ok || !regionTile.ok || !placeTile.ok) return;

    let sumGlobeT = 0;
    let sumRegionT = 0;
    let sumGlobeP = 0;
    let sumRegionP = 0;
    const gridN = 5;
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const u = regionTile.value.uMin + ((regionTile.value.uMax - regionTile.value.uMin) * (i + 0.5)) / gridN;
        const v = regionTile.value.vMin + ((regionTile.value.vMax - regionTile.value.vMin) * (j + 0.5)) / gridN;
        const d = direction(0, u, v);
        const gS = sampleWeatherTile(globeTile.value, EARTH, d, 500);
        const rS = sampleWeatherTile(regionTile.value, EARTH, d, 500);
        expect(gS.ok && rS.ok).toBe(true);
        if (gS.ok && rS.ok) {
          sumGlobeT += gS.value.temperatureK;
          sumRegionT += rS.value.temperatureK;
          sumGlobeP += gS.value.pressurePa;
          sumRegionP += rS.value.pressurePa;
        }
      }
    }
    const count = gridN * gridN;
    expect(Math.abs(sumGlobeT / count - sumRegionT / count)).toBeLessThan(1.5);
    expect(Math.abs(sumGlobeP / count - sumRegionP / count)).toBeLessThan(350);

    const probeDirs: Vector3[] = [];
    for (let k = 0; k < 64; k++) {
      const u = placeTile.value.uMin + ((placeTile.value.uMax - placeTile.value.uMin) * ((k % 8) + 0.5)) / 8;
      const v = placeTile.value.vMin + ((placeTile.value.vMax - placeTile.value.vMin) * (Math.floor(k / 8) + 0.5)) / 8;
      probeDirs.push(direction(0, u, v));
    }

    const grid = gridReads(), tile = { ...placeTile.value, data: grid.count(placeTile.value.data) };
    const iterations = 1000;
    let acc = 0;
    for (let i = 0; i < iterations; i++) {
      const res = sampleWeatherTile(tile, EARTH, probeDirs[i & 63]!, 10 + (i & 255) * 10);
      expect(res.ok).toBe(true);
      if (res.ok) acc += res.value.speedMS;
    }
    expect(acc).toBeGreaterThan(0);
    expect(grid.reads).toBe(4 * TILE_CHANNELS * iterations);

    const explanation = explainWeatherAt(EARTH, earthClimate, probeDirs[0]!, 500, t);
    expect(explanation.ok).toBe(true);
    if (explanation.ok) {
      expect(explanation.value.reasons.length).toBeGreaterThan(0);
      expect(explanation.value.dominantCloudKind.length).toBeGreaterThan(0);
    }
  });
});

describe('world weather: field register by height and moment', () => {
  it('answers dynamic weather fields through the register and varies with height and moment', () => {
    const { findWorld } = catalogueSample();
    const host0 = findWorld();
    const dir = direction(0, 0.25, 0.25);

    const lowNow = valueOf(fieldAnswer(host0, 'planet.weatherPressure', { dir, altitudeM: 10 }));
    const highNow = valueOf(fieldAnswer(host0, 'planet.weatherPressure', { dir, altitudeM: 6000 }));
    expect(typeof lowNow.value).toBe('number');
    expect(typeof highNow.value).toBe('number');
    expect(highNow.value as number).toBeLessThan(lowNow.value as number);

    const laterTicks = String(BigInt(host0.address.ticks) + steps(18 * 3600));
    const hostLater = host0.source.host({ ...host0.address, ticks: laterTicks });

    const tempNow = readField(fieldOf('planet.weatherTemperature'), fieldSite(host0, { dir, altitudeM: 10 }));
    const tempLater = readField(fieldOf('planet.weatherTemperature'), fieldSite(hostLater, { dir, altitudeM: 10 }));
    const turbNow = readField(fieldOf('planet.turbulence'), fieldSite(host0, { dir, altitudeM: 10 }));
    const cloudKindNow = readField(fieldOf('planet.weatherCloudKind'), fieldSite(host0, { dir, altitudeM: 10 }));

    expect(typeof tempNow).toBe('number');
    expect(typeof tempLater).toBe('number');
    expect(tempNow).not.toBe(tempLater);
    expect(typeof turbNow).toBe('number');
    expect(turbNow as number).toBeGreaterThanOrEqual(0);
    expect(typeof cloudKindNow).toBe('string');
  });
});
