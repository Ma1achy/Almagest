import { cameraPlace } from '../../core/camera';
import { answering, heard } from '../../core/spawn';
import type { BareMessage, BareRequest } from '../../engine/bare-choice';
import type { Jobs } from '../../engine/jobs';
import { openAddress, type Destination } from './address';
import { answerFrame } from './frames';
import { OpenGalaxies } from './galaxies';
import { BareSelection } from './selection';
import { OpenUniverse } from './universe';
import { untilLoaded } from './until-loaded';
import { EndlessWeb, workedTiles } from './web-stream';

const MAKE_MS = 4;

self.onmessage = answering(async ({ data }: MessageEvent<Destination>) => {
  const { opened, sky, root, near } = await openAddress(data);
  const wake = (news?: unknown) => { self.postMessage({ wake: true, news } satisfies BareMessage); };
  const galaxies = new OpenGalaxies(sky, root, undefined, () => { wake(); });
  let crew: Promise<Jobs> | undefined;
  const startCrew = async () => {
    const { pageCrew } = await untilLoaded('The makers of the page', () => import('./crew')), { jobs, ground } = pageCrew(wake);
    selection.ground = ground;
    galaxies.jobs = jobs;
    heard(startThings(), 'Plants and stones');
    return jobs;
  };
  const startThings = async () => {
    const { pageThings } = await untilLoaded('Plants and stones', () => import('./things-crew'));
    selection.things = pageThings(wake);
    wake();
  };
  const web = new EndlessWeb(async (tile, signal, urgency) => workedTiles(await (crew ??= startCrew()), data.seed)(tile, signal, urgency), () => { wake(); }, {}, data.seed);
  const selection = new BareSelection(undefined, undefined, undefined, new OpenUniverse(web, galaxies));
  web.tree.addTile(near.key, near.rows);

  self.onmessage = answering(async ({ data: request }: MessageEvent<BareRequest>) => {
    const { camera, frames } = request, first = !crew;
    const lookRound = () => { web.look(cameraPlace(camera, frames), (camera.mode ?? 'orbit') === 'orbit' ? { frame: frames.scene, cell: [0, 0, 0], offset: [...camera.panGal] } : undefined, request.nowS); };
    if (!first) lookRound();
    await answerFrame(selection, request, wake);
    await (crew ??= startCrew());
    if (first) lookRound();
    if (galaxies.make(MAKE_MS)) wake();
  });
  self.postMessage({ opened } satisfies BareMessage);
});
