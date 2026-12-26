import type { BareMessage } from '../../engine/bare-choice';
import { openAddress, type Destination } from './address';
import { answerFrames } from './frames';
import { BareSelection } from './selection';

self.onmessage = ({ data }: MessageEvent<Destination>) => {
  const { opened, around } = openAddress(data), selection = new BareSelection();
  answerFrames(selection, {
    around() {
      for (const edit of around()) selection.catalogue.stage(edit);
      selection.catalogue.publish();
    },
    ground: async () => (await import('./ground-crew')).groundCrew(),
  });
  self.postMessage({ opened } satisfies BareMessage);
};
