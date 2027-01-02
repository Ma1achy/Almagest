import type { Millimetres, Radians } from '../../../../../core/units';
import { nextPowerOfTwo } from '../gpu-pack';
import { lashPieces, type LashPiece } from './lashes';
import { GLOBE_CENTRE_MM, MARGIN_SAMPLES, marginTable } from './margins';
import type { EyeRecord, EyeState, Pair } from './record';
import { FINEST_COLOUR_MM } from './vision';

// source: Engiscope: a window of 16 mm in 1024 cells, which holds a lash of .07 mm in some four cells
const WIDEST_WINDOW_MM = 16;
const CELL_MM = WIDEST_WINDOW_MM / 1024;

export interface Anatomy {
  readonly words: Float32Array<ArrayBuffer>;
  readonly pupilRadiusMm: Millimetres;
  readonly windowMm: Millimetres;
  readonly grid: number;
  readonly quick: boolean;
  readonly lashCount: number;
  readonly nearLashes: number;
  readonly lashesBeforePupilMm: Millimetres;
}

const widest = (eye: EyeRecord) => Math.max(...eye.pupil.map(lobe => Math.hypot(...lobe.at) + Math.max(...lobe.half)));

const QUICK_GRID = 256;
const FINE_PIXEL_RAD: Radians = 1.5e-4;

export function waveWindow(eye: EyeRecord, pupilMm: Millimetres, pixelRad: Radians, quick = false): { readonly windowMm: Millimetres; readonly grid: number } {
  // source: light of |field|^2 needs a window of twice the pupil; a finer pixel needs a wider one, wavelength / window an angle
  const windowMm = Math.max(2.2 * pupilMm * widest(eye), Math.min(WIDEST_WINDOW_MM, FINEST_COLOUR_MM / pixelRad));
  if (quick) return { windowMm: 2.2 * pupilMm * widest(eye), grid: pixelRad < FINE_PIXEL_RAD ? 2 * QUICK_GRID : QUICK_GRID };
  const grid = Math.max(2 * QUICK_GRID, Math.min(1024, nextPowerOfTwo(Math.floor(windowMm / (CELL_MM * (pixelRad < FINE_PIXEL_RAD ? 1.25 : 2.5))))));
  return { windowMm, grid };
}

export function packAnatomy(eye: EyeRecord, state: EyeState, pupilMm: Millimetres, toward: Pair, pixelRad: Radians, pieces = lashPieces(eye, state), quick = false): Anatomy {
  const pupilRadiusMm = pupilMm / 2, { windowMm, grid } = waveWindow(eye, pupilMm, pixelRad, quick);
  const crosses = (piece: LashPiece) => [0, 1].every(axis => Math.abs(piece.at[axis]! - toward[axis]! * piece.at[2]) < 0.5 * windowMm + piece.lengthMm);
  const near = pieces.filter(crosses), rest = pieces.filter(piece => !crosses(piece));

  const header = 5, lidWords = 4, lobeWords = 2, lashWords = 3, waveWords = 2;
  const lidsAt = header, lobesAt = lidsAt + eye.lids.length * lidWords, marginsAt = lobesAt + eye.pupil.length * lobeWords;
  const wavesAt = marginsAt + eye.lids.length * MARGIN_SAMPLES, lashesAt = wavesAt + waveWords;
  const words = new Float32Array((lashesAt + Math.max(1, pieces.length) * lashWords) * 4);
  const put = (row: number, ...values: readonly number[]) => words.set(values, row * 4);

  put(0, eye.lids.length, eye.pupil.length, pieces.length, near.length);
  put(1, lidsAt, lobesAt, lashesAt, wavesAt);
  put(2, pupilRadiusMm, windowMm, toward[0], toward[1]);
  put(3, MARGIN_SAMPLES, eye.seed >>> 0);
  put(4, -GLOBE_CENTRE_MM);
  eye.lids.forEach((lid, i) => {
    const from = (lid.comesFromDeg * Math.PI) / 180, marginAt = marginsAt + i * MARGIN_SAMPLES;
    put(lidsAt + i * lidWords, Math.cos(from), Math.sin(from), ...lid.cornersMm);
    const lashes = lid.lashes, shaded = lashes ? (lashes.follicles * lashes.grown * lashes.diameterMm) / (lashes.reachMm[1] - lashes.reachMm[0]) : 0;
    put(lidsAt + i * lidWords + 1, marginAt, lid.thicknessMm, lid.foldMm, lid.plateMm);
    put(lidsAt + i * lidWords + 2, ...lid.passes, shaded);
    put(lidsAt + i * lidWords + 3, ...(lashes?.reachMm ?? [0, 0]));
    words.set(marginTable(eye.lids, i, state), marginAt * 4);
  });
  eye.pupil.forEach((lobe, i) => {
    const turn = (lobe.turnDeg * Math.PI) / 180;
    put(lobesAt + i * lobeWords, ...lobe.at, ...lobe.half);
    put(lobesAt + i * lobeWords + 1, lobe.power, Math.cos(turn), Math.sin(turn));
  });
  const wave = eye.waveUm;
  put(wavesAt, wave.defocus, wave.spherical, ...wave.astigmatism);
  put(wavesAt + 1, ...wave.coma, ...wave.trefoil);
  [...near, ...rest].forEach((piece, i) => {
    put(lashesAt + i * lashWords, ...piece.at, piece.radiiMm[0]);
    put(lashesAt + i * lashWords + 1, ...piece.along, piece.lengthMm);
    put(lashesAt + i * lashWords + 2, piece.lid, piece.lash, piece.radiiMm[1]);
  });
  const lashesBeforePupilMm = near.reduce((sum, piece) => sum + piece.at[2], 0) / Math.max(1, near.length);
  return { words, pupilRadiusMm, windowMm, grid, quick, lashCount: pieces.length, nearLashes: near.length, lashesBeforePupilMm };
}
