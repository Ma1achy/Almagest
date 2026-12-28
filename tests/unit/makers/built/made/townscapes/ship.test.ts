import { valueOf } from '../../../../names/value';
import { expect, it } from 'vitest';
import { shipAsk, stationAsk } from '../../../../../../src/session/worlds/craft-asked';
import { shapesOf, turnsOf } from '../../../../../../src/makers/built/made/core';
import { PICTURES } from '../../../../../../src/makers/built/made/pictures';
import { fixedOf, madeItems } from '../../../../../../src/makers/built/made/things';
import { madeThing } from '../../../../../../src/kinds/built/constructed-models/world';
import { marsSpin, shipOf } from '../../../../../../src/kinds/built/space-ship/world';
import { stationNow, stationOf } from '../../../../../../src/kinds/built/space-station/world';
import { work } from '../../../../../../src/kinds/built/space-ship/work';
import { onSite } from '../../../../../../src/engine/run/things/scene';
import { livingSphere } from '../../../../../../src/engine/simulate/worlds/scene';
import { WORLDS } from '../../../../../../src/makers/land/planet-sites/living/record';
import { PICTURED, madeStage } from '../../../../../../src/session/worlds/made-stage';
import { SECOND } from '../../../../../../src/universe/time/clock';

const line = (n: string) => PICTURES.find(p => p[0] === n)![1], count = (l: string) => shapesOf(l).reduce((a, s) => a + s.triangles, 0), wide = (l: string) => { const s = shapesOf(l); return Math.max(...s.map(q => Math.hypot(...q.high.map((x, i) => x - q.low[i]!)))); };
const PLAIN = 'craft over id=mars-spin yaw=90 pitch=90', APART = `${PLAIN} loose=1`;
it('has the same triangles whether its cabins are a part of their own or not, and turns them as fast as their weight asks', () => {
  expect(count(APART)).toBe(count(PLAIN)); expect(turnsOf(PLAIN)).toEqual([]); const [t, ...more] = turnsOf(APART); expect(more).toEqual([]);
  const w = valueOf(work(marsSpin())); expect(t!.perS).toBeCloseTo(1 / w.turnS, 6); expect(Math.hypot(...t!.axis)).toBeCloseTo(1, 9); expect(w.armM * (2 * Math.PI * t!.perS) ** 2).toBeCloseTo(3.7, 4);
}, 120_000);
it('turns by the clock, and nothing else of it does', () => {
  const items = valueOf(madeItems(line('mars-spin'), onSite(0, [0, 0, 0], 0).place)), turning = items.filter(i => i.data.turns), way = (d: (typeof items)[number]['data'], s: bigint) => (madeThing.time!(d as never, SECOND * s) as { way: number }).way;
  expect(turning.length).toBeGreaterThan(0); expect(turning.length).toBeLessThan(items.length); for (const i of turning) { expect(fixedOf(i.data).turns).toBe(2); expect(way(i.data, 0n)).toBe(0); expect(Math.sin(way(i.data, 15n))).toBeCloseTo(0, 4); expect(way(i.data, 4n)).toBeGreaterThan(1); }
  const still = items.find(i => !i.data.turns)!; expect(fixedOf(still.data).turns).toBe(0); expect(way(still.data, 7n)).toBe(0);
  const wing = valueOf(madeItems(line('station-sun'), onSite(0, [0, 0, 0], 0).place)).find(i => i.data.turns)!; expect(fixedOf(wing.data).turns).toBe(1);
}, 240_000);
it('is another one for another number, the same for the same, and grows with its task', () => {
  const ship = (n: number) => `${PLAIN} ${shipAsk(shipOf(n))}`, station = (n: number) => `base station ${stationAsk(stationOf(n))}`;
  expect(shapesOf(ship(3))).toEqual(shapesOf(ship(3))); expect(count(ship(3))).not.toBe(count(ship(4))); expect(shapesOf(station(3))).toEqual(shapesOf(station(3))); expect(shapesOf(station(3))).not.toEqual(shapesOf(station(4)));
  expect(shapesOf(`base station ${stationAsk(stationNow())}`)).toEqual(shapesOf('base station'));
  expect(wide(`${PLAIN} ${shipAsk({ ...marsSpin(), loadKg: 3e5, crew: 20 })}`)).toBeGreaterThan(1.2 * wide(PLAIN)); expect(wide(`base station ${stationAsk({ ...stationNow(), workW: 1.2e5 })}`)).toBeGreaterThan(wide('base station'));
}, 400_000);
const openMade = (name: string) => PICTURED(name) ? valueOf(madeStage(name, (id, at, radiusM) => livingSphere(WORLDS.wet, id, at, radiusM))) : null;
it('opens by name, also with a number', () => { for (const n of ['mars-spin', 'mars-spin-push', 'mars-spin~7', 'mars-spin-push~7', 'station~12', 'station-sun~12']) expect(openMade(n)?.laid?.[0]?.line, n).toMatch(/^(craft|base) /); expect(openMade('dock~3')).toBeNull(); });
