import { cameraPlace } from '../../engine/render/camera/flight/state';
import { answering } from '../../core/workers/spawn';
import type { BareMessage, BareRequest } from '../../engine/render/frame/choice';
import type { Jobs } from '../../engine/run/jobs/queue';
import { catalogueCauses, recipeNow } from '../web/recipe';
import { NONE } from '../../universe/common';
import { plugs } from '../plug/cards';
import { openPlugs } from '../plug/worlds';
import { systemFaces } from '../star-systems/births/reader';
import { openAddress, type Destination } from './address';
import { answerFrame } from '../frames';
import { OpenGalaxies } from '../galaxy/galaxies';
import { galaxyPicture } from '../galaxy/picture-time';
import { BareSelection } from '../selection';
import { OpenUniverse } from '../world';
import { untilLoaded } from '../until-loaded';
import { EndlessWeb, workedTiles } from '../web/stream';
import { observerPlace, visitEpoch } from '../web/visit-clock';

const MAKE_MS = 4;
const scope = self;

scope.onmessage = answering(async ({ data }: MessageEvent<Destination>) => {
  const result = await openAddress(data);
  if (!result.ok) { scope.postMessage({ refused: result.error.message } satisfies BareMessage); return; }
  const { opened, sky, root, near, now, emissionEtaMpc } = result.value, how = data.how ?? NONE, causes = catalogueCauses(how);
  const wake = (news?: unknown, behind?: boolean) => { scope.postMessage({ wake: true, news, behind } satisfies BareMessage); };
  const galaxies = new OpenGalaxies(sky, root, undefined, () => { wake(); }, undefined, now);
  const clock = { seed: data.seed, how, mode: data.mode ?? 'everywhere', stoppedAt: data.stoppedAt };
  const worlds = openPlugs(plugs, clock, () => { wake(); });
  let crew: Promise<Jobs> | undefined;
  const startCrew = async () => {
    const { pageCrew, NearbySystems } = await untilLoaded('The makers of the page', () => import('./crew')), { jobs, ground } = pageCrew(wake);
    selection.ground = ground;
    universe.nearby = new NearbySystems(systemFaces(clock), how, () => { wake(); });
    galaxies.jobs = jobs;
    worlds.start();
    return jobs;
  };
  const web = new EndlessWeb(async (tile, signal, urgency, epoch) => workedTiles(await (crew ??= startCrew()), data.seed, causes)(tile, signal, urgency, epoch), behind => { wake(undefined, behind); }, { population: epoch => sky.standPopulation(epoch) }, data.seed, () => { galaxies.jobs?.turned(); });
  const universe = new OpenUniverse(web, galaxies);
  const selection = new BareSelection(undefined, worlds, undefined, universe);
  web.prime(near.key, near, now);
  galaxies.useEpoch(now, data.mode === 'light-stopped' ? data.stoppedAt?.place : undefined);
  galaxies.hold(opened.frames.scene, opened.params, 0, near.key, emissionEtaMpc);

  scope.onmessage = answering(async ({ data: request }: MessageEvent<BareRequest>) => {
    const visit = visitEpoch(data, request.time);
    if (!visit.ok) { scope.postMessage({ refused: visit.error.message } satisfies BareMessage); return; }
    const epoch = recipeNow(how, visit.value.moment);
    if (!epoch.ok) {
      web.cancelWork();
      galaxies.cancelWork();
      const { result, transfer } = await answerFrame(selection, request, wake, epoch.error);
      scope.postMessage(result, { transfer });
      return;
    }
    const observer = data.mode === 'light-running' ? observerPlace(cameraPlace(request.camera, request.frames), root) : visit.value.stopped;
    galaxies.useEpoch(epoch.value, observer);
    const picture = galaxyPicture(galaxies, request, request.bodies === undefined ? selection.scene : request.bodies);
    const { camera, frames } = picture.request, first = !crew;
    if (request.systemRecords?.size && !universe.charts) {
      const { SystemCharts } = await untilLoaded('System orbits', () => import('../map/charts'));
      universe.charts = new SystemCharts();
    }
    const ahead = (request.ahead ?? []).map(then => cameraPlace(then.camera, then.frames));
    if (picture.ahead) ahead.push(picture.ahead);
    const lookRound = () => { web.look(cameraPlace(camera, frames), { ahead, epoch: epoch.value, nowS: request.nowS, seen: { camera, frames },
      about: (camera.mode ?? 'orbit') === 'orbit' ? { frame: frames.scene, cell: [0, 0, 0], offset: [...camera.panGal] } : undefined }); };
    if (!first) lookRound();
    const { result, transfer } = await answerFrame(selection, picture.request, wake, undefined, picture.time);
    scope.postMessage(result, { transfer });
    if (first) lookRound();
    await (crew ??= startCrew());
    if (galaxies.make(MAKE_MS)) wake();
  });
  scope.postMessage({ opened } satisfies BareMessage);
});
