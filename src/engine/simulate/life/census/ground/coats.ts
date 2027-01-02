import greenRows from '../../../../../makers/life/flora/small-green/kinds.tsv?raw';
import { smooth } from '../../../../../makers/land/terrain/noise';
import type { CensusEntry, CrowdGroup } from '../form';
import { seasonOf } from '../season';
import { bell, form, pair, rows, type Floor } from './floor';

interface Green { readonly name: string; readonly form: string; readonly wet: [number, number]; readonly light: [number, number]; readonly salt: [number, number]; readonly drown: [number, number]; readonly wall: number; readonly coldC: number; readonly soil: number; readonly rateMmYr: number; readonly rmaxMm: number; readonly spanYr: number; readonly tauYr: number; readonly highMm: number; readonly seedM2Yr: number }
const GREEN: readonly Green[] = rows(greenRows).map(w => ({
  name: w[0]!, form: w[1]!, seedM2Yr: Number(w[2]), rateMmYr: Number(w[4]), rmaxMm: Number(w[5]), spanYr: Number(w[6]), wet: pair(w[8]!), light: pair(w[9]!), salt: pair(w[12]!), drown: pair(w[13]!),
  wall: Number(w[15]), coldC: Number(w[16]), soil: Number(w[17]), highMm: Number(w[18]), tauYr: Number(w[19]),
}));

const MOSS_FORMS: ReadonlySet<string> = new Set(['cushion', 'carpet', 'frond', 'turf', 'thallus']), FILM_FORMS: ReadonlySet<string> = new Set(['film', 'soilcrust', 'scales']);
const groupOfGreen = (row: Green): CrowdGroup => row.drown[0] > 0 ? 'seaweed' : FILM_FORMS.has(row.form) ? 'microbe' : MOSS_FORMS.has(row.form) ? 'moss' : 'lichen';

function greenFit(row: Green, at: Floor): number {
  const { face, under, shore, salty } = at;
  if (row.drown[0] > 0 && !shore) return 0;
  const salt = salty >= row.salt[0] - 0.05 ? smooth(Math.min(1, row.salt[1] + 0.2), row.salt[1], salty) : smooth(row.salt[0] - 0.3, row.salt[0], salty);
  const soil = row.soil >= 1 ? smooth(0.02, 0.3, face.soilShare) : row.soil <= 0 ? smooth(0.6, 0.1, face.soilShare) : 1 - 0.5 * Math.abs(face.soilShare - row.soil);
  const steep = smooth(row.wall * 1.5 + 0.45, row.wall * 1.5 + 0.1, face.slope), cold = smooth(row.coldC - 5, row.coldC + 5, face.coldestMonthC);
  const wetness = row.drown[0] > 0 ? 1 : bell(face.wetness, row.wet);
  return wetness * bell(under, row.light) * salt * soil * steep * cold * smooth(60, 40, face.warmestMonthC);
}

export function greenEntries(at: Floor): CensusEntry[] {
  const fits = GREEN.map(row => ({ row, fit: greenFit(row, at) })).filter(({ fit }) => fit > 0.002), all = fits.reduce((a, { fit }) => a + fit, 0);
  return fits.map(({ row, fit }): CensusEntry => {
    const group = groupOfGreen(row), radiusM = Math.min(row.rmaxMm, row.rateMmYr * Math.min(row.spanYr || 100, 100)) / 1000;
    // source: PRIOR, coats share the bare floor by how well each does; thrive as far as the room lets their patches grow
    const cover = fit * fit / Math.max(all, 1), perM2 = cover / (Math.PI * (radiusM * radiusM));
    const one = form(row.name, row.name, group, { heightM: row.highMm / 1000, widthM: 2 * radiusM, patchM: Math.max(2, 40 * radiusM), lifeYr: Math.max(row.spanYr, row.tauYr * 3), medium: group === 'seaweed' ? 'sea-floor' : 'ground' });
    return { form: one, perM2, cover, leaf: seasonOf('evergreen', at.face, at.yearPhase), why: `wet ${at.face.wetness.toFixed(2)}, light ${at.under.toFixed(2)}, coldest ${at.face.coldestMonthC.toFixed(0)} C` };
  });
}

