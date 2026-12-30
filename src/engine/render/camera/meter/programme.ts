import type { CandelaPerM2, Metres, Millimetres, Seconds } from '../../../../core/units';
import { wantedExposure } from '../capture/meter';
import type { InstrumentRecord } from '../capture/records';

export interface CameraNow {
  readonly momentS: Seconds;
  readonly exposureS: Seconds;
  readonly fNumber: number;
  readonly iso: number;
  readonly focusDistanceM: Metres;
}

const SETTLED_AFTER_S = 5;
// source: camera/meter/auto-exposure-hist.wgsl: the picture's own exposure closes in with .45 s and never quicker than 3.25 stops in that time
const FOLLOWS_S = 0.45, MOST_STOPS_A_SECOND = 3.25 / FOLLOWS_S;
// source: ESTIMATE: a phone or mirrorless lens runs from far to near in some .4 s; it starts again only when the subject has left what is sharp
const FOCUS_ACROSS_S = 0.4, FOCUS_DEAD_BAND = 0.5;

const share = (seconds: Seconds) => 1 - Math.exp(-seconds / FOLLOWS_S);
function glide(from: number, to: number, seconds: Seconds): number {
  const stops = Math.log2(to / from), most = MOST_STOPS_A_SECOND * seconds;
  return from * 2 ** Math.max(-most, Math.min(most, stops * share(seconds)));
}

const nearestM = (instrument: InstrumentRecord): Metres => instrument.focus.nearestM ?? Math.max(0.1, (10 * instrument.lens.focalLengthMm) / 1000);

function blurMm({ medium }: InstrumentRecord): Millimetres {
  const across = medium.kind === 'digital' ? (Math.hypot(medium.widthPx, medium.heightPx) * medium.pixelSizeUm) / 1000 : medium.kind === 'film' ? Math.hypot(...medium.formatMm) : 43.3;
  return (0.03 * across) / 43.3;
}

export function focusFollows(instrument: InstrumentRecord, fromM: Metres, subjectM: Metres, fNumber: number, seconds: Seconds): Metres {
  const nearest = nearestM(instrument), power = 1 / nearest, from = 1 / Math.max(nearest, fromM), to = 1 / Math.max(nearest, subjectM);
  // source: thin lens: a blur circle of c mm stands for a step of 1000 c N / f^2 in dioptres; c is the usual .03 mm of film 43.3 mm across, in step with the size of this one
  const sharp = (1000 * blurMm(instrument) * fNumber) / instrument.lens.focalLengthMm ** 2, most = (power / FOCUS_ACROSS_S) * seconds;
  if (Math.abs(to - from) < FOCUS_DEAD_BAND * sharp) return fromM;
  const now = from + Math.max(-most, Math.min(most, to - from));
  return now > 1e-9 ? 1 / now : Infinity;
}

export function cameraFollows(instrument: InstrumentRecord, before: CameraNow | undefined, light: { readonly meteredCdM2: CandelaPerM2; readonly subjectM: Metres }, momentS: Seconds): CameraNow {
  const { exposure, focus } = instrument, wanted = wantedExposure(instrument, light.meteredCdM2), auto = focus.auto === true;
  const settledFocus = auto ? Math.max(nearestM(instrument), light.subjectM) : focus.focusDistanceM;
  if (!before || momentS < before.momentS || momentS - before.momentS > SETTLED_AFTER_S || exposure.program === 'M' || exposure.program === 'replay')
    return { momentS, exposureS: wanted.exposureS, fNumber: wanted.fNumber, iso: wanted.iso, focusDistanceM: settledFocus };
  const seconds = momentS - before.momentS;
  return {
    momentS, exposureS: glide(before.exposureS, wanted.exposureS, seconds), fNumber: glide(before.fNumber, wanted.fNumber, seconds), iso: glide(before.iso, wanted.iso, seconds),
    focusDistanceM: auto ? focusFollows(instrument, before.focusDistanceM, light.subjectM, before.fNumber, seconds) : focus.focusDistanceM,
  };
}

export const asExposed = (instrument: InstrumentRecord, { exposureS, fNumber, iso, focusDistanceM }: CameraNow): InstrumentRecord =>
  ({ ...instrument, exposure: { ...instrument.exposure, exposureS, fNumber, iso }, focus: { ...instrument.focus, focusDistanceM, fNumber } });
