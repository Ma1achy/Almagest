import fungiRows from '../../../../../makers/life/flora/fungi/needs.tsv?raw';
import type { PlaceWeb } from '../../../../../makers/life/biospheres';
import { sat, smooth } from '../../../../../makers/land/terrain/noise';
import type { CensusEntry } from '../form';
import { monthly } from '../season';
import { bell, form, pair, rows, type Floor } from './floor';

interface Fruiting { readonly name: string; readonly eats: string; readonly hosts: readonly string[]; readonly warmC: [number, number]; readonly drop: boolean; readonly wetLeast: number; readonly many: number; readonly gapMm: number; readonly crawlMmYr: number; readonly lastsDays: number }
export const FRUITING: readonly Fruiting[] = rows(fungiRows).map(w => ({
  name: w[0]!, eats: w[1]!, hosts: w[2]!.split(','), warmC: pair(w[5]!), drop: w[6] === '1', wetLeast: Number(w[7]), gapMm: Number(w[9]), many: Number(w[10]), crawlMmYr: Number(w[11]), lastsDays: Number(w[12]),
}));

// source: PRIOR, share of the wood floor under threads that fruit in a good year, and dead wood lying in it
const THREAD_SHARE = 0.01, ROTTING = 0.3;

export function fruitingEntries(at: Floor, web: PlaceWeb): CensusEntry[] {
  const { face, under, yearPhase } = at, warm = monthly(face.monthlyWarmthC, yearPhase), falling = warm < monthly(face.monthlyWarmthC, yearPhase - 1 / 12);
  const wet = sat(face.wetness * (0.6 + 0.4 * smooth(10, 80, monthly(face.monthlyRainMm, yearPhase))));
  const trees = web.species.filter(s => s.record.role === 'producer' && s.record.body.heightM.value >= 3), trunks = trees.reduce((a, s) => a + s.densityPerM2, 0);
  if (!trunks) return [];
  return FRUITING.flatMap((row): CensusEntry[] => {
    const host = row.hosts.includes('*') ? 1 : trees.reduce((a, s) => a + (row.hosts.includes(s.record.baseDesign.originalName) ? s.densityPerM2 : 0), 0) / trunks;
    const season = row.lastsDays > 300 ? 1 : bell(warm, row.warmC) * (row.drop && !falling ? 0 : 1) * smooth(row.wetLeast - 0.1, row.wetLeast + 0.1, wet);
    const threads = THREAD_SHARE * host * (row.eats === 'wood' || row.eats === 'killer' ? ROTTING : 1) * sat(1 - under * 0.5);
    const perM2 = threads * row.many / Math.PI * season;
    if (perM2 < 1e-7) return [];
    const one = form(row.name, `${row.name} fruit`, 'fruit-body', { heightM: 0.08, widthM: 0.06, company: row.many, patchM: Math.max(2, row.crawlMmYr / 100), lifeYr: Math.max(1, row.lastsDays) / 365.25, habit: 'annual' });
    return [{ form: one, perM2, cover: 0, leaf: { leaf: 1, turned: 0, growth: season }, why: `${row.eats} of ${row.hosts.join(',')}, ${warm.toFixed(0)} C ${falling ? 'and falling' : 'and rising'}, wet ${wet.toFixed(2)}` }];
  });
}

