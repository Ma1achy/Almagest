import { pieceBegins } from '../../core/tape/pieces';
import { mark } from '../../core/tape/start';
import { supplyCatalogue } from '../../universe/catalogue/read';
import { codeAhead, codeAtRest } from '../plug/code';
import { crewReader } from './reader';
import { webTileJobs, type TileAnswer } from '../../engine/simulate/web/work';
import { keepOffCatalogue } from '../../universe/catalogue/access';
import type { WorkPort } from '../../engine/run/memory/port';
import { universeFrame } from '../../core/physics/frames/coordinates';
import { placeOf } from '../../universe/catalogue';
import { attemptAsync, broken, succeeded } from '../../core/result';
import { catalogueJobs, type GalaxyAnswer } from './catalogue-plan';
import { initialGalaxy, rememberedGalaxy } from './start-work';
import { webPopulation } from './web-population';
import { prepareStands } from '../../engine/render/waters/level';
import { daySkies, outshinesGalaxy } from '../../engine/render/level/day-sky';
import { channelsOf } from '../../engine/render/picture/bands';
import { pictureNow } from '../../engine/render/level/picture-now';
import { webFrustum } from '../../engine/render/level/web';
import { galaxyWorkKey, sendDraw, type DrawMessage } from '../galaxy/draw';
import type { LandingWish } from '../things/landing';
import { cameraPlace } from '../../engine/render/camera/flight/state';
import { answering, heard, noteFault } from '../../core/workers/spawn';
import { sayFault } from '../../universe/address/faces';
import { atPlace } from '../../engine/run/fields/addressed';
import type { BareMessage, BareRequest, HeldQuestion } from '../../engine/render/frame/choice';
import { recipeNow } from '../web/recipe';
import { NONE, sameSky } from '../../universe/common';
import { cosmologyIn } from '../../universe/cosmology';
import { growthAtScaleFactor } from '../../universe/time/epochs';
import { addressOf } from '../galaxy/address';
import { wishName } from '../galaxy/search';
import { plugs } from '../plug/cards';
import { openPlugs } from '../plug/worlds';
import { systemFaces } from '../star-systems/births/reader';
import { openingAt, type Destination } from './address';
import { openingRecords } from './job-port';
import { supplyOffered } from '../../engine/run/memory/offered';
import { answerFrame, answerHeld } from '../frames';
import type { AsideRequest } from '../../engine/render/frame/aside';
import { structurePieces } from '../../engine/render/frame/structure-pieces';
import { OpenGalaxies } from '../galaxy/galaxies';
import { galaxyPicture } from '../galaxy/picture-time';
import { BareSelection } from '../selection';
import { OpenUniverse } from '../world';
import { untilLoaded } from '../until-loaded';
import { EndlessWeb, workedTiles } from '../web/stream';
import { observerPlace, visitEpoch, type VisitTime } from '../web/visit-clock';
import type { Sight } from '../../universe/time/sight';

mark('frame worker runs');
const opening = openingRecords();
supplyOffered(() => opening, async () => (await import('../../generated/offered.gen.json')).default);
const MAKE_MS = 4;
const scope = self;
keepOffCatalogue(() => broken('Ask the shared crew queue for catalogue work in the frame worker'));

// source: OURS, a question asked aside or a landing may come while the makers still load, and is answered once the world is open
const early: MessageEvent[] = [];
scope.onmessage = (first: MessageEvent<Destination>) => {
  scope.onmessage = event => { early.push(event); };
  open(first);
};
const open = answering(async ({ data }: MessageEvent<Destination>) => {
  const result = openingAt(data);
  if (!result.ok) { scope.postMessage({ refused: result.error.message } satisfies BareMessage); return; }
  const visitStart = result.value, { now, causes, centre, observer } = visitStart;
  const root = universeFrame(), how = data.how ?? NONE, catalogue = { seed: data.seed, causes, how };
  const wake = (news?: unknown, behind?: boolean) => { scope.postMessage({ wake: true, news, behind } satisfies BareMessage); };
  const { pageCrew } = await untilLoaded('The makers of the page', () => import('./crew'));
  const { jobs, ground: makeGround, opened: openedStar } = pageCrew(wake);
  supplyCatalogue(crewReader(jobs, name => galaxies.shown(name)?.radiusPx ?? 0));
  const galaxies = new OpenGalaxies({ key: galaxyWorkKey(catalogue),
    read: (address, epoch, observer, reason) => jobs.request<GalaxyAnswer>(catalogueJobs, 'record',
      { ...catalogue, address, now: { eta: epoch.eta }, observer }, reason),
    async seek(wish) {
      const home = !causes && sameSky(how, NONE) && (await import('../worlds/design/homes')).keptHome(data.seed, wishName(wish));
      return home ? succeeded(addressOf(home)) : rememberedGalaxy(jobs, catalogue, { start: wish.start, centre: placeOf(wish.fromMpc) });
    },
  }, root, jobs, () => { wake(); }, undefined, now, how);
  galaxies.stood = (address, etaMpc) => {
    heard(import('./stars').then(async ({ rootAhead }) => {
      const made = await rootAhead(jobs, { seed: data.seed, how, address }, etaMpc);
      if (!made.ok) noteFault('Could not make the star tree ahead', sayFault(made.error));
    }), 'The star tree of ' + address);
  };
  const clock = { seed: data.seed, how, mode: data.mode ?? 'everywhere', stoppedAt: data.stoppedAt };
  let currentSight: VisitTime = { mode: data.mode ?? 'everywhere', stoppedAt: data.stoppedAt };
  const worlds = openPlugs(plugs, clock, () => { wake(); });
  let crew: Promise<void> | undefined, goal: Promise<unknown> | undefined, goElsewhere = (_address: string) => {};
  const elsewhere = new Promise<void>(done => { goElsewhere = address => { if (address !== data.goal) done(); }; });
  const prepareGoal = () => goal ??= data.goal === undefined ? Promise.resolve() : import('./goal').then(({ goalAhead }) => goalAhead(jobs, { seed: data.seed, how }, data.goal!, data.time ?? 0n))
    .then(made => { if (!made.ok) noteFault('The first place could not be prepared', sayFault(made.error)); });
  const startCrew = async () => {
    const [ground, { NearbySystems }] = await Promise.all([
      untilLoaded('The ground makers', makeGround),
      untilLoaded('Nearby star systems', () => import('../worlds/nearby')),
    ]);
    selection.ground = ground;
    mark('ground makers there');
    universe.nearby = new NearbySystems(systemFaces(clock), how, () => { wake(); });
    worlds.start();
    wake();
    heard(worlds.ahead('systems'), 'The kinds of bodies of a star system');
    // source: OURS, a hand that makes a piece of the goal loads the code of it then, and the other hands have theirs after the goal's own pieces, or as soon as somebody goes elsewhere
    heard(Promise.race([Promise.allSettled([goal]), elsewhere]).then(() => { codeAhead(jobs); }), 'Loading the makers ahead');
  };
  let standFault: string | undefined;
  let openingTileFault: { address: Parameters<EndlessWeb['prime']>[0]; message: string } | undefined;
  const cosmology = cosmologyIn(how);
  const web = new EndlessWeb(workedTiles(jobs, data.seed, causes),
    behind => { wake(undefined, behind); },
    { crewSamples: true, growthAtScaleFactor: scale => growthAtScaleFactor(scale, cosmology) },
    data.seed, () => { galaxies.jobs?.turned(); });
  const population = webPopulation(web, catalogue, jobs, wake);
  const universe = new OpenUniverse(web, galaxies, undefined, { jobs, wake });
  const selection = new BareSelection(undefined, worlds, undefined, universe);
  galaxies.useEpoch(now, observer);

  const fromWeb = !visitStart.address;
  let finding = fromWeb, firstFrame = true;
  const openGalaxy = async () => {
    const found = await initialGalaxy(jobs, catalogue, visitStart,
      address => worlds.prime({ address, moment: data.time ?? 0n }));
    finding = false;
    mark('first galaxy found');
    if (!found.ok) {
      scope.postMessage(visitStart.address ? { refused: found.error.message } : { openingFault: found.error.message } satisfies BareMessage);
      return;
    }
    const { opened, tile, emissionEtaMpc } = found.value;
    galaxies.hold(opened.frames.scene, opened.params, 0, tile, emissionEtaMpc, now.eta);
    const prime = attemptAsync(() => jobs.request<TileAnswer>(webTileJobs, 'tile', { ...catalogue, ...tile, now }, 'screen'),
      why => ({ kind: 'web tile', message: 'Could not make the opening tile. ' + String(why) } as const)).then(answer => {
      if (!answer.ok || !answer.value.ok) {
        const fault = answer.ok ? answer.value : answer;
        if (!fault.ok) openingTileFault = { address: tile, message: fault.error.message };
        wake();
        return;
      }
      if (galaxies.epoch === now.eta && !web.hasTile(tile, now.eta)) web.prime(tile, answer.value.value, now);
      wake();
    });
    heard(prime, 'The opening web tile');
    scope.postMessage({ opened } satisfies BareMessage);
    heard(prepareGoal(), 'The first place could not be prepared');
  };
  scope.onmessage = answering(async ({ data: request }: MessageEvent<(BareRequest & WorkPort) | DrawMessage | HeldQuestion | { landing: LandingWish } | { landAhead: Pick<LandingWish, 'asked' | 'star'> } | { expected: readonly LandingWish[] } | { onlyExpected: string | undefined } | { timeSight: Sight } | AsideRequest>) => {
    pieceBegins('camera' in request ? 'picture asked for' : `word of the page, ${Object.keys(request).join(' ')}`);
    if ('aside' in request) {
      const { answerAside } = await import('../inquiry/aside');
      scope.postMessage({ aside: request.aside, told: answerAside(selection, request.ask) } satisfies BareMessage);
      return;
    }
    if ('question' in request) {
      scope.postMessage({ inquiryId: request.inquiryId, told: await answerHeld(selection, request.question) } satisfies BareMessage);
      return;
    }
    if ('onlyExpected' in request) {
      if (request.onlyExpected === undefined) jobs.pressed(); else jobs.expect(request.onlyExpected);
      return;
    }
    if ('draw' in request) return sendDraw(catalogue, jobs, request);
    if ('timeSight' in request) {
      currentSight = request.timeSight.mode === 'light-stopped'
        ? { mode: 'light-stopped', stoppedAt: request.timeSight.stoppedAt }
        : { mode: request.timeSight.mode, stoppedAt: undefined };
      clock.mode = currentSight.mode ?? 'everywhere';
      clock.stoppedAt = currentSight.stoppedAt;
      wake();
      return;
    }
    if ('landing' in request) {
      const { landing } = request;
      jobs.press(landing.asked.address);
      goElsewhere(landing.asked.address);
      if (landing.star) openedStar(landing.star);
      await (crew ??= startCrew());
      selection.ground?.preload(landing, worlds.groundTake, { seed: data.seed, how });
      return;
    }
    if ('landAhead' in request) {
      const { asked, star } = request.landAhead;
      jobs.press(asked.address);
      goElsewhere(asked.address);
      if (star) openedStar(star);
      await (crew ??= startCrew());
      if (worlds.groundTake) heard(atPlace(worlds.groundTake, 'world-land', asked), 'The land of ' + asked.address);
      return;
    }
    if ('expected' in request) {
      for (const { star } of request.expected) if (star) openedStar(star);
      await (crew ??= startCrew());
      selection.ground?.expect(request.expected, worlds.groundTake, { seed: data.seed, how });
      return;
    }
    const visit = visitEpoch(currentSight, request.time);
    if (!visit.ok) { scope.postMessage({ refused: visit.error.message } satisfies BareMessage); return; }
    const epoch = recipeNow(how, visit.value.moment);
    if (!epoch.ok) {
      web.cancelWork();
      galaxies.cancelWork();
      const { result, transfer } = await answerFrame(selection, request, wake, epoch.error);
      scope.postMessage(result, { transfer });
      return;
    }
    jobs.pictureLacks(true);
    const observer = currentSight.mode === 'light-running' ? observerPlace(cameraPlace(request.camera, request.frames), root) : visit.value.stopped;
    galaxies.useEpoch(epoch.value, observer);
    const bodies = request.bodies === undefined ? selection.scene : request.bodies, picture = galaxyPicture(galaxies, request, bodies);
    const { camera, frames } = picture.request;
    const first = firstFrame;
    firstFrame = false;
    if (first && fromWeb) web.stand({ frame: root, ...centre }, epoch.value);
    population.prepare(epoch.value);
    if (request.systemRecords?.size && !universe.charts) {
      const { SystemCharts } = await untilLoaded('System orbits', () => import('../map/charts'));
      universe.charts = new SystemCharts();
    }
    const ahead = (request.ahead ?? []).map(then => cameraPlace(then.camera, then.frames));
    if (picture.ahead) ahead.push(picture.ahead);
    const shows = pictureNow(picture.request.bodies ?? bodies, camera, frames);
    galaxies.shows = shows;
    const channels = request.pictureBands && channelsOf(request.pictureBands), skies = daySkies(picture.request.bodies ?? bodies, camera, frames);
    if (channels && !channels.ok) noteFault('Could not read the bands of the picture', sayFault(channels.error));
    galaxies.outshone = channels?.ok ? pxPerM => outshinesGalaxy(skies, channels.value, pxPerM) : undefined;
    const lookRound = () => { web.look(cameraPlace(camera, frames), { ahead, epoch: epoch.value, nowS: request.nowS, seen: { camera, frames }, now: shows,
      about: frames.scene.kind !== 'universe' && (camera.mode ?? 'orbit') === 'orbit' ? { frame: frames.scene, cell: [0, 0, 0], offset: [...camera.panGal] } : undefined }); };
    if (!first && !finding) lookRound();
    const stands = prepareStands(web.sea, webFrustum(camera, frames, web.space, web.sea.originCell), jobs,
      () => { wake(undefined, true); });
    heard(stands.then(sampled => {
      if (sampled.ok && !sampled.value) return;
      const fault = sampled.ok ? undefined : 'Could not make the web stands. ' + sampled.error.message;
      if (fault !== standFault) {
        standFault = fault;
        wake();
      }
    }), 'The web could not be sampled ahead');
    const { result, transfer } = await answerFrame(selection, picture.request, wake, undefined, picture.time,
      (inquiryId, told) => { scope.postMessage({ inquiryId, told } satisfies BareMessage); });
    if (population.fault) result.reading.faults.push(population.fault);
    if (standFault) result.reading.faults.push(standFault);
    if (openingTileFault && !web.hasTile(openingTileFault.address, epoch.value.eta)) result.reading.faults.push(openingTileFault.message);
    const { late, chosen } = result.reading;
    for (const [owed, what] of [[finding, 'opening galaxy'], [!selection.ground && !!chosen.systems, 'ground makers']] as const) if (owed && !late.includes(what)) late.push(what);
    result.late = late.length;
    jobs.pictureLacks(late.length > 0);
    const { structure, ...rest } = result;
    scope.postMessage(rest, { transfer });
    if (structure) for (const structurePiece of structurePieces(result.reading.eye.address, structure)) scope.postMessage({ structurePiece } satisfies BareMessage);
    if (first && fromWeb) heard(openGalaxy(), 'Could not open the starting galaxy');
    if (first && !fromWeb) lookRound();
    if (!crew) heard(crew = startCrew(), 'Could not open the ground makers');
    if (first) heard(crew.then(() => codeAtRest(jobs)), 'Preparing the makers after the first picture');
    if (galaxies.make(MAKE_MS) || selection.underWay) wake();
  });
  for (const event of early.splice(0)) scope.onmessage(event);
  if (fromWeb) scope.postMessage({ webOpened: { centre, frames: { scene: root, known: [root] } } } satisfies BareMessage);
  else await openGalaxy();
});
