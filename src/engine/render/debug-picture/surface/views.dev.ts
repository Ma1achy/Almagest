import type { OpenWorld, WorldHost } from '../../level/open-world';
import { contactMarks } from '../contact.dev';
import { soundMarks } from '../sound.dev';

export function surfaceViews(host: WorldHost): OpenWorld {
  const faces = { sound: soundMarks(host), contact: contactMarks(host) };
  return {
    roots: [],
    levels: () => ({}),
    drawView(out, view, request, reading, marks) {
      if (marks?.surfaceFace) faces[marks.surfaceFace].drawView?.(out, view, request, reading);
    },
  };
}
