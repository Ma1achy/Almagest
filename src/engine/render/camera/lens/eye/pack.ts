import type { Millimetres } from '../../../../../core/units';
import { lashPieces, type LashPiece } from './lashes';
import { between, CORNEA_MM, GLOBE_CENTRE_MM, GLOBE_MM, MARGIN_SAMPLES, marginTable, toView } from './margins';
import { TEAR_WAVES, tearWaves, type EyeMoment } from './motion';
import type { EyeRecord, Pair } from './record';

export const LASH_SLABS = 4;
export const WAVE_GRID = 256;

export interface Anatomy {
  readonly words: Float32Array<ArrayBuffer>;
  readonly pupilRadiusMm: Millimetres;
  readonly windowMm: Millimetres;
  readonly lashCount: number;
  readonly nearLashes: number;
  readonly slabsMm: readonly Millimetres[];
  readonly cut: boolean;
}

function slabsOf(near: readonly LashPiece[]): readonly Millimetres[] {
  if (near.length === 0) return [];
  const depths = near.map(piece => piece.at[2]).sort((a, b) => a - b);
  const count = Math.min(LASH_SLABS, near.length);
  return Array.from({ length: count }, (_, k) => depths[Math.floor(((k + 0.5) / count) * depths.length)]!);
}

const nearestSlab = (slabs: readonly Millimetres[], depth: Millimetres) =>
  slabs.reduce((best, slab, k) => (Math.abs(slab - depth) < Math.abs(slabs[best]! - depth) ? k : best), 0);

export function packAnatomy(eye: EyeRecord, moment: EyeMoment, pupilMm: Millimetres, toward: Pair, pieces = lashPieces(eye, moment)): Anatomy {
  const pupilRadiusMm = pupilMm / 2;
  const widest = Math.max(...eye.pupil.map(lobe => Math.hypot(...lobe.at) + Math.max(...lobe.half)));
  const windowMm = Math.max(5, pupilMm * widest * 1.35);
  const crosses = (piece: LashPiece) => {
    const reach = 0.55 * windowMm + piece.lengthMm;
    return piece.at[2] > 0 && Math.abs(piece.at[0] - toward[0] * piece.at[2]) < reach && Math.abs(piece.at[1] - toward[1] * piece.at[2]) < reach;
  };
  const near = pieces.filter(crosses), rest = pieces.filter(piece => !crosses(piece));
  const slabsMm = slabsOf(near);

  const header = 5, lidWords = 4, lobeWords = 2, lashWords = 3, waveWords = 3 + TEAR_WAVES;
  const lidsAt = header, lobesAt = lidsAt + eye.lids.length * lidWords, marginsAt = lobesAt + eye.pupil.length * lobeWords;
  const wavesAt = marginsAt + eye.lids.length * MARGIN_SAMPLES, lashesAt = wavesAt + waveWords;
  const words = new Float32Array((lashesAt + Math.max(1, pieces.length) * lashWords) * 4);
  const put = (row: number, ...values: readonly number[]) => words.set(values, row * 4);

  put(0, eye.lids.length, eye.pupil.length, pieces.length, near.length);
  put(1, lidsAt, lobesAt, lashesAt, wavesAt);
  put(2, pupilRadiusMm, windowMm, toward[0], toward[1]);
  put(3, MARGIN_SAMPLES, eye.seed >>> 0, CORNEA_MM, GLOBE_MM);
  put(4, -GLOBE_CENTRE_MM);
  eye.lids.forEach((lid, i) => {
    const from = (lid.comesFromDeg * Math.PI) / 180, marginAt = marginsAt + i * MARGIN_SAMPLES;
    put(lidsAt + i * lidWords, Math.cos(from), Math.sin(from), ...lid.cornersMm);
    put(lidsAt + i * lidWords + 1, lid.tear.heightMm, lid.tear.radiusMm, lid.thicknessMm, marginAt);
    const lashes = lid.lashes, shaded = lashes ? (lashes.count * lashes.diameterMm) / (lashes.reachMm[1] - lashes.reachMm[0]) : 0;
    put(lidsAt + i * lidWords + 2, ...lid.passes, lid.foldMm);
    put(lidsAt + i * lidWords + 3, lid.plateMm, shaded, ...(lashes?.reachMm ?? [0, 0]));
    words.set(marginTable(lid, moment), marginAt * 4);
  });
  eye.pupil.forEach((lobe, i) => {
    const turn = (lobe.turnDeg * Math.PI) / 180;
    put(lobesAt + i * lobeWords, ...lobe.at, ...lobe.half);
    put(lobesAt + i * lobeWords + 1, lobe.power, Math.cos(turn), Math.sin(turn));
  });
  const wave = eye.waveUm;
  // source: ESTIMATE: small steady wavering of focus; .015 um over 6 mm is .012 D
  const waver = 0.015 * Math.sin(1.4 * moment.momentS + 0.3) + 0.008 * Math.sin(3.1 * moment.momentS);
  put(wavesAt, wave.defocus + waver, wave.spherical, ...wave.astigmatism);
  put(wavesAt + 1, ...wave.coma, ...wave.trefoil);
  put(wavesAt + 2, ...wave.pentafoil, 0, TEAR_WAVES);
  words.set(tearWaves(eye, moment.tearAgeS), (wavesAt + 3) * 4);
  [...near, ...rest].forEach((piece, i) => {
    put(lashesAt + i * lashWords, ...piece.at, piece.radiusMm);
    put(lashesAt + i * lashWords + 1, ...piece.along, piece.lengthMm);
    put(lashesAt + i * lashWords + 2, piece.lid, i < near.length ? nearestSlab(slabsMm, piece.at[2]) : -1);
  });
  const cut = near.length > 0 || eye.lids.some((lid, i) => {
    const table = words.subarray((marginsAt + i * MARGIN_SAMPLES) * 4);
    return Array.from({ length: MARGIN_SAMPLES }, (_, k) => k).some(k => {
      const [x, y] = toView(lid, between(lid.cornersMm[0], lid.cornersMm[1], k / (MARGIN_SAMPLES - 1)), table[k * 4]!), depth = table[k * 4 + 1]!;
      return Math.hypot(x - toward[0] * depth, y - toward[1] * depth) < pupilRadiusMm * widest + 0.3;
    });
  });
  return { cut, words, pupilRadiusMm, windowMm, lashCount: pieces.length, nearLashes: near.length, slabsMm };
}
