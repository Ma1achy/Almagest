import type { CandelaPerM2 } from '../../../../../core/units';
import { eyeLives, type EyeLife, type LightAtEye } from './alive';
import { lashPieces, LASH_PIECES } from './lashes';
import { marginTable, lidCurve, MARGIN_SAMPLES, between, toView } from './margins';
import { eyeAt } from './motion';
import { packAnatomy } from './pack';
import type { EyeRecord, EyeState } from './record';
import { chromaticDefocusD, FINEST_COLOUR_MM, glarePerSr, glareShare, pupilDiameterMm } from './vision';

const degrees = (radians: number) => (radians * 180) / Math.PI;

export function inspectEye(eye: EyeRecord, state: EyeState, luminanceCdM2: CandelaPerM2, withOutline: boolean) {
  const moment = eyeAt(eye, state), pupilMm = eye.pupilMm ?? pupilDiameterMm(luminanceCdM2, eye.ageYears);
  const plan = packAnatomy(eye, moment, pupilMm, [0, 0], FINEST_COLOUR_MM / 16);
  const pieces = lashPieces(eye, moment);
  const glare = (angleDeg: number) => glarePerSr(angleDeg, eye.ageYears, eye.pigment);
  const lids = eye.lids.map((lid, index) => {
    const table = marginTable(eye.lids, index, moment), middle = Math.round((-lid.cornersMm[0] / (lid.cornersMm[1] - lid.cornersMm[0])) * (MARGIN_SAMPLES - 1)) * 4;
    const outer = table[middle + 2]!, depth = Math.max(0.1, table[middle + 3]!);
    const own = pieces.filter(piece => piece.lid === index);
    const outline = Array.from({ length: MARGIN_SAMPLES }, (_, i) => toView(lid, between(lid.cornersMm[0], lid.cornersMm[1], i / (MARGIN_SAMPLES - 1)), table[i * 4]!));
    return {
      comesFromDeg: lid.comesFromDeg, marginMm: lidCurve(eye.lids, index, moment).heightMm,
      darkensFromDeg: degrees(Math.atan((outer - pupilMm / 2) / depth)), blackFromDeg: degrees(Math.atan((outer + pupilMm / 2) / depth)),
      lashes: own.length / LASH_PIECES,
      ...(withOutline ? { outlineMm: outline, lashesMm: own.map(({ at, along, lengthMm, radiiMm, lash }) => ({ lash, at, along, lengthMm, radiiMm })) } : {}),
    };
  });
  return {
    ageYears: eye.ageYears, pigment: eye.pigment, pupilDiameterMm: pupilMm, pupil: eye.pupil, facets: eye.facets,
    squint: moment.squint, shut: moment.shut, gazeUpDeg: moment.gazeUpDeg, blinks: moment.blinks, waveUm: eye.waveUm, waveGrid: { cells: plan.grid, windowMm: plan.windowMm, arcsecPerCell: degrees(FINEST_COLOUR_MM / plan.windowMm) * 3600 },
    lids, lashPiecesBeforePupil: plan.nearLashes, lashesBeforePupilMm: plan.lashesBeforePupilMm,
    glareShare: glareShare(0.1, 90, eye.ageYears, eye.pigment), cieGlarePerSr: { deg1: glare(1), deg10: glare(10), deg30: glare(30) },
    chromaticD: { nm450: chromaticDefocusD(450), nm590: chromaticDefocusD(590), nm650: chromaticDefocusD(650) },
  };
}

const TOLD_AT_S = [0, 0.1, 0.3, 1, 3, 10, 30, 60, 300, 600, 1800] as const;

export function eyeFrom(eye: EyeRecord, before: LightAtEye, after: LightAtEye, speed: number) {
  let life: EyeLife = eyeLives(eye, undefined, before, 0, speed), now = 0;
  const course = TOLD_AT_S.map(afterS => {
    while (now < afterS) { now = Math.min(afterS, now + (now < 10 ? 1 / 60 : 2)); life = eyeLives(eye, life, after, now, speed); }
    const { pupilMm, squint, shut, rating, coneCdM2, rodCdM2, coneGone, rodGone } = life;
    return { afterS, pupilMm, squint, shut, glareRating: rating, usedToCdM2: coneCdM2, rodsUsedToCdM2: rodCdM2, conePigmentGone: coneGone, rodPigmentGone: rodGone };
  });
  return { adaptationSpeed: speed, course };
}
