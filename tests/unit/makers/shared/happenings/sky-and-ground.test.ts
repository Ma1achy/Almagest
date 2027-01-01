import { beforeAll, describe, expect, it } from 'vitest';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { seconds, steps } from '../../../../../src/universe/time/clock';
import type { Happenings } from '../../../../../src/makers/shared/happenings/gives';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

// source: found by search among the stars about the measured `plants` place, seed 1: a sea world of 273 K with air.
const WORLD = '10/297/449/222/0>11/1405/-1/2/0>A3';
const HOUR = 3600, DAY = 24 * HOUR;
const at = (s: number) => steps(s);
type Place = readonly [latRad: number, lonRad: number];
const place = ([lat, lon]: Place): { middle: Vector3; radiusM: number } => ({ middle: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], radiusM: 5000 });
// source: found by search in the first days of that world, a place under rain and one where snow comes and goes
const STORMY: Place = [0.07, 4.39], SNOWY: Place = [-0.52, 2.63];

describe('the sky and the ground of a world found by search', () => {
  let there: Happenings;
  beforeAll(async () => {
    const face = await facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'world-events')!)('happenings');
    if (!face.ok) throw Error(face.error.kind);
    const opened = await face.value.of({ address: WORLD, moment: 0n });
    if (!opened.ok) throw Error(opened.error.kind);
    there = opened.value;
  }, 600000);

  const told = (kind: string, fromS: number, toS: number, spot: Place = STORMY) => {
    const answer = there.between({ from: at(fromS), to: at(toS), area: place(spot) }, kind);
    if (!answer.ok) throw Error(answer.error.kind);
    expect(answer.value.tooMany).toEqual([]);
    return answer.value.happenings;
  };

  it('has rain, a rainbow and a halo', () => {
    for (const kind of ['rain', 'rainbow', 'halo']) {
      expect(told(kind, 0, 6 * DAY).length, kind).toBeGreaterThan(0);
    }
  }, 600000);

  it('lays snow that has melted within three days', () => {
    const [snow] = told('snow-lying', 0, 6 * DAY, SNOWY);
    expect(snow!.strength).toBeGreaterThan(0.1);
    expect(seconds(snow!.end - snow!.start)).toBeLessThan(3 * DAY);
  }, 600000);

  it('shows aurora under its own oval in dark, clear hours', () => {
    const lats = [0.6, 0.8, 1, 1.2, 1.4];
    const seen = lats.flatMap(lat => told('aurora', 0, 10 * DAY, [lat, 0]));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]!.why).toContain('keV');
  }, 600000);

  it('tells the same rainbow asked alone, forwards or back', () => {
    const [bow] = told('rainbow', 0, 6 * DAY);
    expect(told('rainbow', seconds(bow!.start), seconds(bow!.start) + HOUR)[0]).toEqual(bow);
    const next = there.next(bow!.start - 1n, { kind: 'rainbow', area: place(STORMY) });
    expect(next.ok && next.value.id).toBe(bow!.id);
  }, 600000);

  it('starts no fire without a place to stand', () => {
    const answer = there.between({ from: 0n, to: at(DAY) }, 'fire');
    expect(answer.ok && answer.value.happenings).toEqual([]);
  });
});

// source: found by search for air that feeds a fire and warmth that dries its plants: 19.4 % of oxygen and 296 K in the mean; dead grass holds 8 to 15 % of water under the storms here, and a stroke lights it below 20 %
const WARM = '10/273/448/247/0>11/-1/11/-3/4>A1';

describe('thunder and fire on a warm world found by search', () => {
  it('goes from a spark to burnt ground that comes back', async () => {
    const face = await facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'world-events')!)('happenings');
    if (!face.ok) throw Error(face.error.kind);
    const opened = await face.value.of({ address: WARM, moment: 0n });
    if (!opened.ok) throw Error(opened.error.kind);
    const [lat, lon] = [0.42, 6.07];
    const area = { middle: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)] as Vector3, radiusM: 5000 };
    const span = { from: 0n, to: at(30 * DAY), area };
    const flashes = opened.value.between(span, 'lightning');
    expect(flashes.ok && flashes.value.happenings.length).toBeGreaterThan(0);
    const fires = opened.value.between(span, 'fire'), scars = opened.value.between(span, 'burn-scar');
    if (!fires.ok || !scars.ok) throw Error('not told');
    const [fire] = fires.value.happenings, scar = scars.value.happenings.find(s => s.parent === fire?.id);
    expect(fire!.strength).toBeGreaterThan(1e5);
    expect(scar!.start).toBe(fire!.end);
    expect(seconds(scar!.end - scar!.start)).toBeGreaterThan(365 * DAY);
  }, 1200000);
});
