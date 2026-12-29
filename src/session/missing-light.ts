import type { RendererSession } from './renderer-session';
import { channelNotes } from '../photometric/spectra';
import { seenObs } from '../photometric/scene/units';
import { noteText } from '../photometric/physics/spectrum/passband';

/** What the drawn channels leave out, one line each; empty when nothing is. */
export const missingLight = (session: RendererSession) => {
  const notes = channelNotes(seenObs(session.params, session.camera, session.obs));
  return notes.map((n, c) => n ? noteText(session.obs.bandLabels[c]!, n) : '').filter(Boolean);
};
