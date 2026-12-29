import type { BareMessage } from '../../engine/bare-choice';
import { WEB_SPACE } from '../flight-marks';
import { openAddress, type Destination } from './address';
import { answerFrames } from './frames';
import { BareSelection } from './selection';

self.onmessage = ({ data }: MessageEvent<Destination>) => {
  const { opened, around } = openAddress(data), selection = new BareSelection();
  answerFrames(selection, {
    ...data.web ? { web: WEB_SPACE } : {
      around() {
        for (const edit of around()) selection.catalogue.stage(edit);
        selection.catalogue.publish();
      },
    },
    ground: async () => (await import('./ground-crew')).groundCrew(),
    fields: async () => (await import('./field-crew')).fieldViews(() => self.postMessage({ wake: true } satisfies BareMessage)),
  });
  self.postMessage({ opened } satisfies BareMessage);
};
