import { cameraPlace } from '../../core/camera/state';
import { answering } from '../../core/spawn';
import type { BareMessage, BareRequest } from '../../engine/choice';
import type { Jobs } from '../../engine/jobs';
import { NONE } from '../../universe/common';
import { plugs } from '../plug/cards';
import { openPlugs } from '../plug/worlds';
import { openAddress, type Destination } from '../bare/address';
import { answerFrame } from '../frames';
import { OpenGalaxies } from '../bare/galaxies';
import { BareSelection } from '../selection';
import { OpenUniverse } from '../world';
import { untilLoaded } from '../until-loaded';
import { EndlessWeb, workedTiles } from '../bare/web-stream';

const MAKE_MS = 4;

self.onmessage = answering(async ({ data }: MessageEvent<Destination>) => {
  const { opened, sky, root, near } = await openAddress(data);
  const wake = (news?: unknown, behind?: boolean) => { self.postMessage({ wake: true, news, behind } satisfies BareMessage); };
  const galaxies = new OpenGalaxies(sky, root, undefined, () => { wake(); });
  const worlds = openPlugs(plugs, data.how ?? NONE, () => { wake(); });
  let crew: Promise<Jobs> | undefined;
  const startCrew = async () => {
    const { pageCrew } = await untilLoaded('The makers of the page', () => import('../bare/crew')), { jobs, ground } = pageCrew(wake);
    selection.ground = ground;
    galaxies.jobs = jobs;
    worlds.start();
    return jobs;
  };
  const web = new EndlessWeb(async (tile, signal, urgency) => workedTiles(await (crew ??= startCrew()), data.seed)(tile, signal, urgency), behind => { wake(undefined, behind); }, {}, data.seed, () => { galaxies.jobs?.turned(); });
  const universe = new OpenUniverse(web, galaxies);
  const selection = new BareSelection(undefined, worlds, undefined, universe);
  web.tree.addTile(near.key, near.rows);

  self.onmessage = answering(async ({ data: request }: MessageEvent<BareRequest>) => {
    const { camera, frames } = request, first = !crew;
    if (request.systemRecords?.size && !universe.charts) {
      const { SystemCharts } = await untilLoaded('System orbits', () => import('../bare/system-charts'));
      universe.charts = new SystemCharts();
    }
    const ahead = (request.ahead ?? []).map(then => cameraPlace(then.camera, then.frames));
    const lookRound = () => { web.look(cameraPlace(camera, frames), { ahead, nowS: request.nowS, seen: { camera, frames },
      about: (camera.mode ?? 'orbit') === 'orbit' ? { frame: frames.scene, cell: [0, 0, 0], offset: [...camera.panGal] } : undefined }); };
    if (!first) lookRound();
    await answerFrame(selection, request, wake);
    await (crew ??= startCrew());
    if (first) lookRound();
    if (galaxies.make(MAKE_MS)) wake();
  });
  self.postMessage({ opened } satisfies BareMessage);
});
