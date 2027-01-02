import { expect, vi } from 'vitest';
import { openWeb } from '../../engine/render/web/open';
import { cameraIn } from '../../../../src/engine/render/camera/flight/view-axes';
import { facingRows } from '../../../../src/engine/render/camera/flight/orientation';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../src/engine/render/frame/choice';
import { GLYPHS } from '../../../../src/engine/render/glyphs/dots';
import { visibleBands } from '../../../../src/engine/render/matter/surface/answers';
import { SolidScene } from '../../../../src/engine/render/things/scene';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { READY, workerCrew, type CrewCall, type CrewPort } from '../../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../../src/engine/run/jobs/queue';
import { slices } from '../../../../src/engine/run/memory/slices';
import { childFrame } from '../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../src/core/result';
import { groundJobs } from '../../../../src/kinds/land/planet/land/page/work';
import { pageMaker } from '../../../../src/kinds/land/planet/land/page/maker';
import { planetPlan } from '../../../../src/kinds/land/planet/requests';
import { thingJobs } from '../../../../src/kinds/shared/registry/thing-jobs';
import { WORLD_KINDS } from '../../../../src/kinds/shared/registry/world';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { FlatBodies } from '../../../../src/session/bodies';
import { BareTravel } from '../../../../src/session/flight/travel';
import type { BareSession } from '../../../../src/session/index';
import { BareSelection } from '../../../../src/session/selection';
import { FlatThings } from '../../../../src/session/things/index';
import { designNamed } from '../../../../src/session/worlds/design';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { flightFrames } from '../../../../src/universe/time/scene-frames';

const HOME = '10/273/448/247/0';

// source: OURS, the hands answer many short jobs between two frames of a page
const TURNS_A_FRAME = 40;

export interface Asked { readonly source: string; readonly job: string; readonly data: unknown; made?: object }

const wishOf = ({ source, job, data }: CrewCall) => source + '|' + job + '|' + JSON.stringify(data);

export function standingIn(name: string, widthPx = 320, heightPx = 200) {
  const design = designNamed(name)!, { look, frame } = design.scene, camera = defaultCamera(widthPx, heightPx), scene = { ...flightFrames(1).scene, id: HOME };
  let find: (axes: unknown) => void = () => {};
  const session = { camera, clock: new UniverseClock(), changes: new UniverseChanges({ seed: 1 }), params: PRESETS.spiral, address: HOME,
    flightFrames: () => session.travel?.flightFrames() ?? { scene, known: [scene] }, gpu: { bodies: null as unknown }, flat: { heldStars: () => [] }, markDirty() {}, notice: vi.fn(),
    travel: undefined as BareTravel | undefined,
    axesNear: () => new Promise(done => { find = done; }),
    useAxes: ({ frame: galaxy }: { frame: typeof scene }) => {
      Object.assign(camera, cameraIn(camera, session.flightFrames(), galaxy));
      session.address = galaxy.id;
      session.travel!.inScene({ scene: galaxy, known: [galaxy] });
    } };
  const trip = session.travel = new BareTravel(session as unknown as BareSession, 1);
  trip.openDesign(design);
  trip.put({ at: look!.eye, rows: facingRows(look!.fwd, look!.up).flat() }, frame);
  const run = slices([...thingJobs(WORLD_KINDS), { id: planetPlan.id, jobs: groundJobs }]);
  const asked: string[] = [], unanswered = new Set<string>(), hands: Asked[][] = [];
  const makeHand = (): CrewPort => {
    const mine: Asked[] = [], own = hands.push(mine), waiting: CrewCall[] = [];
    let busy = false;
    const port: CrewPort = { terminate() {}, postMessage(message) {
      if (!('source' in message)) return;
      waiting.push(message);
      const wish = wishOf(message);
      // source: engine/run/jobs/crew.ts `relieve`, a first form that stands behind other work is given anew to a free hand and is still one wish
      if (!unanswered.has(wish)) asked.push(wish);
      unanswered.add(wish);
      if (!busy) void work();
    } };
    async function work() {
      busy = true;
      for (let call = waiting.shift(); call; call = waiting.shift()) {
        const { id, source, job, data } = call;
        const told: Asked = { source, job, data };
        mine.push(told);
        const answer = await run({ id, source, job, data } as never), reply = answer && 'reply' in answer ? answer.reply : { id, error: 'no answer' };
        if ('made' in reply) told.made = reply.made as object;
        await new Promise(done => setImmediate(done));
        unanswered.delete(wishOf(call));
        port.onmessage?.({ data: reply } as MessageEvent);
      }
      busy = false;
    }
    setTimeout(() => port.onmessage?.({ data: READY } as MessageEvent), own);
    return port;
  };
  const jobs = new Jobs(workerCrew(makeHand, 4));
  const things = new FlatThings(jobs, () => {}), thingsOut = new FlatScene(GLYPHS), late = new Set<string>(), drawn = new SolidScene();
  const selection = new BareSelection(new FlatBodies(() => {}, () => pageMaker(undefined, jobs), () => jobs), undefined, undefined, openWeb());
  let sent: unknown;
  const places = new Set<string>();
  const turn = () => {
    const bodies = session.gpu.bodies === sent ? undefined : structuredClone(session.gpu.bodies);
    sent = session.gpu.bodies;
    const request = { address: session.address, seed: 1, time: session.clock.now, viewChanged: true, picture: true, pictureBands: visibleBands, debug: { ...DEBUG },
      camera: structuredClone(camera), frames: session.flightFrames(), ...bodies ? { bodies } : {} } as unknown as BareRequest;
    const { reading } = selection.answer(request).result, eye = { address: request.address, frames: request.frames } as never;
    const level = things.level(selection.scene, request.camera, request, true);
    late.clear(); places.clear(); thingsOut.spaces.length = 0;
    for (const { level, address } of reading.choices) if (level === 'ground' || level === 'systems') places.add(address);
    for (const cell of level.here(eye, eye)) {
      places.add(cell.address);
      for (const what of level.flat(cell, eye, thingsOut, 0, 0) ?? []) late.add(what);
    }
    const edit = thingsOut.solidsOut.take();
    if (edit) drawn.apply(edit);
    for (const what of reading.late) if (what.startsWith('ground')) late.add(what);
  };
  const settle = async (mostMs = Infinity) => {
    for (let quiet = 0, end = performance.now() + mostMs; quiet < 3 && performance.now() < end;) {
      turn();
      quiet = late.size || jobs.active ? 0 : quiet + 1;
      for (let i = 0; i < TURNS_A_FRAME; i++) await new Promise(done => setImmediate(done));
    }
    return [...places].sort();
  };
  const seen = () => ({ camera: structuredClone(camera), frames: session.flightFrames(), spaces: [...selection['out'].spaces, ...thingsOut.spaces] });
  return { asked, hands, late, drawn, things, turn, settle, seen, jobs, seat: async (n: number) => {
    const galaxy = childFrame(scene.parent!, { id: `10/${n}/354/264/0`, kind: 'galaxy', unitPc: 1800, cell: [30 * n, 1, 2], rotation: [Math.cos(n), 0, Math.sin(n), 0, 1, 0, -Math.sin(n), 0, Math.cos(n)], radius: 40 });
    find(succeeded({ frame: galaxy, params: session.params }));
    await vi.waitFor(() => expect(trip.stars.frame!.parent!.parent!.id).toBe(galaxy.id));
  } };
}

