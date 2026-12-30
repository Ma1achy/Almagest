import greenRows from '../../../../makers/life/flora/small-green/kinds.tsv?raw';
import fungiRows from '../../../../makers/life/flora/fungi/needs.tsv?raw';
import { APART, SALT } from '../../../../makers/life/flora/herbs/wants';
import { WANTS } from '../../../../makers/life/flora/places/place';
import { broken } from '../../../../core/result';
import type { PlaceWeb } from '../../../../makers/life/biospheres';
import type { PlaceConditions } from '../../../../makers/life/biospheres';
import { sat, smooth } from '../../../../makers/land/terrain/noise';
import type { CensusEntry, CrowdForm, CrowdGroup } from './form';
import { monthly, seasonOf, type Habit } from './season';

const bell = (x: number, [at, wide]: readonly [number, number]): number => Math.exp(-0.5 * ((x - at) / wide) ** 2);
const rows = (text: string): string[][] => text.split('\n').filter(line => line && !line.startsWith('#') && !line.startsWith('name\t')).map(line => line.split('\t'));
const pair = (word: string): [number, number] => {
  const [a, b] = word.split(':').map(Number);
  return a === undefined || b === undefined || !Number.isFinite(a + b) ? broken(`A niche row holds value:width, got ${word}`) : [a, b];
};

interface Green { readonly name: string; readonly form: string; readonly wet: [number, number]; readonly light: [number, number]; readonly salt: [number, number]; readonly drown: [number, number]; readonly wall: number; readonly coldC: number; readonly soil: number; readonly rateMmYr: number; readonly rmaxMm: number; readonly spanYr: number; readonly tauYr: number; readonly highMm: number; readonly seedM2Yr: number }
const GREEN: readonly Green[] = rows(greenRows).map(w => ({
  name: w[0]!, form: w[1]!, seedM2Yr: Number(w[2]), rateMmYr: Number(w[4]), rmaxMm: Number(w[5]), spanYr: Number(w[6]), wet: pair(w[8]!), light: pair(w[9]!), salt: pair(w[12]!), drown: pair(w[13]!),
  wall: Number(w[15]), coldC: Number(w[16]), soil: Number(w[17]), highMm: Number(w[18]), tauYr: Number(w[19]),
}));

interface Fruiting { readonly name: string; readonly eats: string; readonly hosts: readonly string[]; readonly warmC: [number, number]; readonly drop: boolean; readonly wetLeast: number; readonly many: number; readonly gapMm: number; readonly crawlMmYr: number; readonly lastsDays: number }
const FRUITING: readonly Fruiting[] = rows(fungiRows).map(w => ({
  name: w[0]!, eats: w[1]!, hosts: w[2]!.split(','), warmC: pair(w[5]!), drop: w[6] === '1', wetLeast: Number(w[7]), gapMm: Number(w[9]), many: Number(w[10]), crawlMmYr: Number(w[11]), lastsDays: Number(w[12]),
}));

const form = (id: string, name: string, group: CrowdGroup, over: Partial<CrowdForm>): CrowdForm => ({
  id: `ground:${group}:${id}`, name, group, medium: 'ground', motion: 'rooted', habit: 'evergreen', heightM: 0.1, widthM: 0.1, company: 1, patchM: 5, lifeYr: 5, fallenYr: 0, ...over,
});

interface Floor { readonly face: PlaceConditions; readonly under: number; readonly yearPhase: number; readonly shore: boolean; readonly salty: number }

// source: PRIOR, spray and salt ground fade out within some 500 m of the sea
const SPRAY_M = 500;

function floorOf(web: PlaceWeb, yearPhase: number): Floor | undefined {
  const face = web.place.dry;
  if (!face) return undefined;
  const { share, understoryLight } = web.cover;
  const under = face.lightShare > 0 ? share * understoryLight / face.lightShare + (1 - share) : 0;
  return { face, under: sat(under), yearPhase, shore: !!web.place.wet && web.place.landShare > 0, salty: web.place.waterWithinM < SPRAY_M ? smooth(SPRAY_M, 0, web.place.waterWithinM) : 0 };
}

const annual = (name: string): Habit => /seedling|poppy|dandelion/.test(name) ? 'annual' : 'evergreen';

// source: the herb table of makers/life/flora/places/place.ts also lists these, which stand in the coat and fruiting rows
const ELSEWHERE: ReadonlySet<string> = new Set(['moss', 'lichen', 'toadstool', 'haircap', 'bonnets', ...FRUITING.map(row => row.name)]);

function herbEntries(at: Floor, counted: ReadonlySet<string>): CensusEntry[] {
  const { face, under, yearPhase, salty } = at, growing = face.monthlyWarmthC.filter(c => c > 5), warm = growing.length ? growing.reduce((a, c) => a + c, 0) / growing.length : face.meanWarmthC;
  const fits = Object.entries(WANTS).filter(([name]) => !APART.has(name) && !ELSEWHERE.has(name) && !counted.has(name)).map(([name, want]) => {
    const soil = smooth(0, 0.22, face.soilShare), slope = smooth(1.6, 0.8, face.slope), brine = SALT.has(name) ? smooth(0, 0.35, salty) : 1 - 0.85 * salty;
    return { name, want, fit: bell(face.wetness, want.wet) * bell(under, want.light) * bell(warm, want.T) * soil * slope * brine };
  }).filter(({ fit }) => fit > 0.002);
  const all = fits.reduce((a, { fit }) => a + fit, 0);
  return fits.map(({ name, want, fit }): CensusEntry => {
    // source: neighbours share the ground in proportion to how well each does (a lottery for room, Sale 1977)
    const perM2 = want.n * fit * fit / Math.max(all, fit), habit = annual(name);
    const one = form(name, name, /moss|sphagnum/.test(name) ? 'moss' : 'herb', { heightM: 0.25 * (want.s ?? 1), widthM: 0.2 * (want.s ?? 1), patchM: want.patch * 4, habit, lifeYr: habit === 'annual' ? 1 : 6 });
    return { form: one, perM2, cover: sat(perM2 * Math.PI * (one.widthM / 2) ** 2), leaf: seasonOf(habit, face, yearPhase), why: `wet ${face.wetness.toFixed(2)}, light ${under.toFixed(2)}, warmth ${warm.toFixed(0)} C` };
  });
}

const groupOfGreen = (row: Green): CrowdGroup => /wrack|sheet|pink|hair|tar/.test(row.form) && row.drown[0] > 0 ? 'seaweed' : /film|soilcrust|scales/.test(row.form) ? 'microbe' : /moss|liverwort/.test(row.name) ? 'moss' : 'lichen';

function greenFit(row: Green, at: Floor): number {
  const { face, under, shore, salty } = at;
  if (row.drown[0] > 0 && !shore) return 0;
  const salt = salty >= row.salt[0] - 0.05 ? smooth(Math.min(1, row.salt[1] + 0.2), row.salt[1], salty) : smooth(row.salt[0] - 0.3, row.salt[0], salty);
  const soil = row.soil >= 1 ? smooth(0.02, 0.3, face.soilShare) : row.soil <= 0 ? smooth(0.6, 0.1, face.soilShare) : 1 - 0.5 * Math.abs(face.soilShare - row.soil);
  const steep = smooth(row.wall * 1.5 + 0.45, row.wall * 1.5 + 0.1, face.slope), cold = smooth(row.coldC - 5, row.coldC + 5, face.coldestMonthC);
  const wetness = row.drown[0] > 0 ? 1 : bell(face.wetness, row.wet);
  return wetness * bell(under, row.light) * salt * soil * steep * cold * smooth(60, 40, face.warmestMonthC);
}

function greenEntries(at: Floor): CensusEntry[] {
  const fits = GREEN.map(row => ({ row, fit: greenFit(row, at) })).filter(({ fit }) => fit > 0.002), all = fits.reduce((a, { fit }) => a + fit, 0);
  return fits.map(({ row, fit }): CensusEntry => {
    const group = groupOfGreen(row), radiusM = Math.min(row.rmaxMm, row.rateMmYr * Math.min(row.spanYr || 100, 100)) / 1000;
    // source: PRIOR, coats share the bare floor by how well each does; thrive as far as the room lets their patches grow
    const cover = fit * fit / Math.max(all, 1), perM2 = cover / (Math.PI * radiusM ** 2);
    const one = form(row.name, row.name, group, { heightM: row.highMm / 1000, widthM: 2 * radiusM, patchM: Math.max(2, 40 * radiusM), lifeYr: Math.max(row.spanYr, row.tauYr * 3), medium: group === 'seaweed' ? 'sea-floor' : 'ground' });
    return { form: one, perM2, cover, leaf: seasonOf('evergreen', at.face, at.yearPhase), why: `wet ${at.face.wetness.toFixed(2)}, light ${at.under.toFixed(2)}, coldest ${at.face.coldestMonthC.toFixed(0)} C` };
  });
}

// source: PRIOR, share of the wood floor under threads that fruit in a good year, and dead wood lying in it
const THREAD_SHARE = 0.01, ROTTING = 0.3;

function fruitingEntries(at: Floor, web: PlaceWeb): CensusEntry[] {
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

export function groundEntries(web: PlaceWeb, yearPhase: number): CensusEntry[] {
  const at = floorOf(web, yearPhase);
  if (!at) return [];
  const earthLine = web.species.some(s => s.record.origin !== 'imagined' && s.record.baseDesign.source.startsWith('earth'));
  if (!earthLine) return [];
  const landPlants = web.stage === 'forest' || web.stage === 'complex';
  if (web.stage === 'lifeless') return [];
  const coats = greenEntries(at).filter(e => landPlants || e.form.group === 'microbe' || web.stage === 'reef' && e.form.group === 'seaweed');
  return landPlants ? [...herbEntries(at, new Set(web.species.map(x => x.record.baseDesign.originalName))), ...coats, ...fruitingEntries(at, web)] : coats;
}
