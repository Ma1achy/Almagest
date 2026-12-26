import { cameraPlace } from '../../core/camera';
import { answering } from '../../core/spawn';
import type { BareMessage, BareRequest } from '../../engine/bare-choice';
import type { Jobs } from '../../engine/jobs';
import { openAddress, type Destination } from './address';
import { answerFrame } from './frames';
import { OpenGalaxies } from './galaxies';
import { BareSelection } from './selection';
import { OpenUniverse } from './universe';
import { EndlessWeb, workedTiles } from './web-stream';

const MAKE_MS = 4;

self.onmessage = answering(async ({ data }: MessageEvent<Destination>) => {
  const { opened, sky, root, near } = await openAddress(data);
  const wake = (news?: unknown) => { self.postMessage({ wake: true, news } satisfies BareMessage); };
  const galaxies = new OpenGalaxies(sky, root, undefined, () => { wake(); });
  let crew: Promise<Jobs> | undefined;
  const fetchCrew = async () => {
    const { jobs, ground } = (await import('./crew')).pageCrew(wake);
    selection.ground = ground;
    return galaxies.jobs = jobs;
  };
  const web = new EndlessWeb(async (tile, signal, urgency) => workedTiles(await (crew ??= fetchCrew()), data.seed)(tile, signal, urgency), () => { wake(); });
  const selection = new BareSelection(undefined, undefined, undefined, new OpenUniverse(web, galaxies));
  for (const { key, rows } of near) web.tree.addTile(key, rows);

  self.onmessage = answering(async ({ data: request }: MessageEvent<BareRequest>) => {
    await answerFrame(selection, request, wake);
    await (crew ??= fetchCrew());
    if (galaxies.make(MAKE_MS)) wake();
    const { camera, frames } = request;
    web.look(cameraPlace(camera, frames), (camera.mode ?? 'orbit') === 'orbit' ? { frame: frames.scene, cell: [0, 0, 0], offset: [...camera.panGal] } : undefined);
  });
  self.postMessage({ opened } satisfies BareMessage);
});
