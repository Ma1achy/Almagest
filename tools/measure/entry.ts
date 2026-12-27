import { NO_FLY_INPUT, RendererSession, defaultSessionState } from '@engine/session/renderer-session';
import { loadUniversePlace } from '@engine/app/bench/load-place';
import { pictureMode } from '../../src/app/bare-picture';
import { Engine } from '../../src/app/measure/engine';
import { Toy } from '../../src/app/measure/toy';
import { framePair } from '../../src/app/measure/frame-pair';
import { Runner, pageStepMs } from '../../src/app/measure/runner';
import { Tap, tapDevices } from '../../src/app/measure/tap';
import { drawOffscreen, readTexture } from '../../src/app/measure/offscreen';
import { pixels } from '../../src/app/measure/subject';
import { belongs } from '../../src/app/measure/modules';
import { account } from '../../src/app/measure/timeline';
import { measurePage } from '../../src/app/measure/page';

measurePage({
  framePair, Runner, pageStepMs, Tap, tapDevices, drawOffscreen, belongs, account,
  resources: async () => new (await import('../../src/app/measure/frame-resources')).FrameResources(),
  async open(subject, canvas, width, height) {
    if (subject === 'toy') return Toy.open(canvas, pixels);
    const session = await RendererSession.create(canvas, () => defaultSessionState(width, height), undefined, pictureMode(new URLSearchParams(location.search)));
    return Engine.open(session, canvas, {
      still: NO_FLY_INPUT, pixels, readTexture,
      load: scene => loadUniversePlace(session, scene),
      marchView: () => import('../../src/engine/volume/march-view'),
    });
  },
});
