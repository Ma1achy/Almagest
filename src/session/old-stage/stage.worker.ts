import { answering } from '../../core/spawn';
import type { BareMessage } from '../../engine/bare-choice';
import { work } from '../../engine/work';
import { drawnMaker } from '../../kinds/planet/land/page-maker';
import type { FlatChange } from '../../universe/flat-catalogue';
import { FlatBodies } from '../bare/bodies';
import { answerFrame } from '../bare/frames';
import { SIDE } from '../bare/ground';
import type { News } from '../bare/held-ground';
import { supplyKinds } from '../bare/kind-crew';
import { BareSelection } from '../bare/selection';
import { FlatThings } from '../bare/things';
import { OpenWorlds } from '../plug/worlds';
import { StageAround, type StageRequest } from './around';

supplyKinds();
const wake = (news?: News) => { self.postMessage({ wake: true, news } satisfies BareMessage); };
const around = new StageAround(), ground = new FlatBodies((pages, map) => { wake(pages || map ? { pages, map } : undefined); }, () => drawnMaker(SIDE));
const selection = new BareSelection(ground, new OpenWorlds({ things: new FlatThings(work(), () => { wake(); }) }), undefined, around);

self.onmessage = answering(async ({ data }: MessageEvent<StageRequest | FlatChange>) => {
  if ('positions' in data) { around.marks.stage(data); return; }
  let request = data;
  if (data.font && data.params && !data.empty) {
    const { result, transfer } = selection.answer(data, true);
    self.postMessage(result, { transfer });
    request = { ...data, font: undefined };
  }
  await answerFrame(selection, request, wake);
});
