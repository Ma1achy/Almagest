import type { CandelaPerM2 } from '../../../../../core/units';
import { lashPieces, LASH_PIECES } from './lashes';
import { marginTable, lidHeightMm, MARGIN_SAMPLES, between, toView } from './margins';
import { eyeAt, tearRoughnessUm } from './motion';
import { packAnatomy } from './pack';
import type { EyeRecord, EyeState } from './record';
import { chromaticDefocusD, glarePerSr, glareShare, pupilDiameterMm } from './vision';

const degrees = (radians: number) => (radians * 180) / Math.PI;

export function inspectEye(eye: EyeRecord, state: EyeState, luminanceCdM2: CandelaPerM2, withOutline: boolean) {
  const moment = eyeAt(eye, state), pupilMm = eye.pupilMm ?? pupilDiameterMm(luminanceCdM2, eye.ageYears);
  const plan = packAnatomy(eye, moment, pupilMm, [0, 0]);
  const pieces = lashPieces(eye, moment);
  const glare = (angleDeg: number) => glarePerSr(angleDeg, eye.ageYears, eye.pigment);
  const lids = eye.lids.map((lid, index) => {
    const table = marginTable(lid, moment), middle = Math.round((-lid.cornersMm[0] / (lid.cornersMm[1] - lid.cornersMm[0])) * (MARGIN_SAMPLES - 1)) * 4;
    const outer = table[middle + 2]!, depth = Math.max(0.1, table[middle + 3]!);
    const own = pieces.filter(piece => piece.lid === index);
    const outline = Array.from({ length: MARGIN_SAMPLES }, (_, i) => toView(lid, between(lid.cornersMm[0], lid.cornersMm[1], i / (MARGIN_SAMPLES - 1)), table[i * 4]!));
    return {
      comesFromDeg: lid.comesFromDeg, marginMm: lidHeightMm(lid, moment),
      darkensFromDeg: degrees(Math.atan((outer - pupilMm / 2) / depth)), blackFromDeg: degrees(Math.atan((outer + pupilMm / 2) / depth)),
      lashes: own.length / LASH_PIECES,
      ...(withOutline ? { outlineMm: outline, lashesMm: own.map(({ at, along, lengthMm, radiusMm, lash }) => ({ lash, at, along, lengthMm, radiusMm })) } : {}),
    };
  });
  return {
    ageYears: eye.ageYears, pigment: eye.pigment, pupilDiameterMm: pupilMm, pupil: eye.pupil, facets: eye.facets,
    squint: moment.squint, shut: moment.shut, gazeUpDeg: moment.gazeUpDeg, blinks: moment.blinks, tearAgeS: moment.tearAgeS, tearRoughnessUm: tearRoughnessUm(moment.tearAgeS),
    lids, lashPiecesBeforePupil: plan.nearLashes, lashDepthsMm: plan.slabsMm,
    glareShare: glareShare(0.1, 90, eye.ageYears, eye.pigment), cieGlarePerSr: { deg1: glare(1), deg10: glare(10), deg30: glare(30) },
    chromaticD: { nm450: chromaticDefocusD(450), nm590: chromaticDefocusD(590), nm650: chromaticDefocusD(650) },
  };
}
