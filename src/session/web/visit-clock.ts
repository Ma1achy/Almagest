import { convert, type Frame, type FramePosition } from '../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../core/result';
import type { Place } from '../../universe/interface';
import type { Moment } from '../../universe/time/clock';
import type { WebRequest } from '../../universe/web/gives';

export type VisitTime = Pick<WebRequest, 'mode' | 'stoppedAt'>;
type StoppedFault = { readonly kind: 'stopped-eye'; readonly message: string };

export function visitEpoch({ mode, stoppedAt }: VisitTime, moment: Moment): Result<{ moment: Moment; stopped?: Place }, StoppedFault> {
  if (mode !== 'light-stopped') return succeeded({ moment });
  if (!stoppedAt) return failed({ kind: 'stopped-eye', message: 'Not in yet: the place and date where light stopped' });
  return succeeded({ moment: stoppedAt.moment, stopped: stoppedAt.place });
}

export function observerPlace(eye: FramePosition, root: Frame): Place {
  const { cell, offset } = convert(eye, root);
  return { cell, offset };
}
