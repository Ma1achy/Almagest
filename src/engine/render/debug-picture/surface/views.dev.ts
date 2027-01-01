import type { OpenWorld, WorldHost } from '../../level/open-world';
import { contactMarks } from '../contact.dev';
import { soundMarks } from '../sound.dev';

const FACE_BY_VIEW: Readonly<Record<string, 'sound' | 'contact'>> = {
  'sound-sources': 'sound',
  contacts: 'contact',
};

export function surfaceViews(host: WorldHost): OpenWorld {
  const faces = { sound: soundMarks(host), contact: contactMarks(host) };
  return {
    roots: [],
    levels: () => ({}),
    drawView(out, view, request, reading, marks) {
      const face = marks?.surfaceFace ?? FACE_BY_VIEW[view];
      if (face) faces[face].drawView?.(out, view, request, reading);
    },
  };
}
