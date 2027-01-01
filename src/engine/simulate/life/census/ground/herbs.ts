import * as det from '../../../../../core/math/det';
import { APART, SALT } from '../../../../../makers/life/flora/herbs/wants';
import { EARTH_HERBS, WANTS } from '../../../../../makers/life/flora/places/place';
import { sat, smooth } from '../../../../../makers/land/terrain/noise';
import type { CensusEntry } from '../form';
import { seasonOf, type Habit } from '../season';
import { bell, form, type Floor } from './floor';
import { FRUITING } from './fruiting';

// source: field guides: these live one season from seed
const ANNUAL: ReadonlySet<string> = new Set(['poppy', 'arctic-poppy', 'seedling']);
// source: field guides: these of the herb table are mosses
const MOSSES: ReadonlySet<string> = new Set(['sphagnum', 'feather-moss']);
const annual = (name: string): Habit => ANNUAL.has(name) ? 'annual' : 'evergreen';

// source: the herb table of makers/life/flora/places/place.ts also lists these, which stand in the coat and fruiting rows
const ELSEWHERE: ReadonlySet<string> = new Set(['moss', 'lichen', 'toadstool', 'haircap', 'bonnets', ...FRUITING.map(row => row.name)]);

export function herbEntries(at: Floor, counted: ReadonlySet<string>): CensusEntry[] {
  const { face, under, yearPhase, salty } = at, growing = face.monthlyWarmthC.filter(c => c > 5), warm = growing.length ? growing.reduce((a, c) => a + c, 0) / growing.length : face.meanWarmthC;
  const fits = EARTH_HERBS.filter(name => !APART.has(name) && !ELSEWHERE.has(name) && !counted.has(name)).map(name => {
    const want = WANTS[name]!;
    const soil = smooth(0, 0.22, face.soilShare), slope = smooth(1.6, 0.8, face.slope), brine = SALT.has(name) ? smooth(0, 0.35, salty) : 1 - 0.85 * salty;
    return { name, want, fit: bell(face.wetness, want.wet) * bell(under, want.light) * bell(warm, want.T) * soil * slope * brine };
  }).filter(({ fit }) => fit > 0.002);
  const all = fits.reduce((a, { fit }) => a + fit, 0);
  return fits.map(({ name, want, fit }): CensusEntry => {
    // source: neighbours share the ground in proportion to how well each does (a lottery for room, Sale 1977)
    const perM2 = want.n * fit * fit / Math.max(all, fit), habit = annual(name);
    const one = form(name, name, MOSSES.has(name) ? 'moss' : 'herb', { heightM: 0.25 * (want.s ?? 1), widthM: 0.2 * (want.s ?? 1), patchM: want.patch * 4, habit, lifeYr: habit === 'annual' ? 1 : 6 });
    return { form: one, perM2, cover: sat(perM2 * Math.PI * det.whole((one.widthM / 2), 2)), leaf: seasonOf(habit, face, yearPhase), why: `wet ${face.wetness.toFixed(2)}, light ${under.toFixed(2)}, warmth ${warm.toFixed(0)} C` };
  });
}

